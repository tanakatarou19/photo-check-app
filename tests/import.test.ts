import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { closeDB, DB_NAME } from '../src/db/db'
import { countAll, loadAll } from '../src/db/repo'
import { detectFormat } from '../src/import/detect'
import { saveImport, validateMeta } from '../src/import/save'
import { ImportSessionStore, type Decoder } from '../src/import/session'

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const WEBP = [...ascii('RIFF'), 0x24, 0, 0, 0, ...ascii('WEBPVP8 ')]
const HEIC = [0, 0, 0, 0x18, ...ascii('ftypheic'), 0, 0, 0, 0]

const file = (name: string, bytes: number[], extra = 100, lastModified = 1) =>
  new File([new Uint8Array([...bytes, ...new Array(extra).fill(0)])], name, { type: 'image/jpeg', lastModified })

class FakeBitmap {
  closed = false
  width = 160
  height = 120
  close() {
    this.closed = true
  }
}

function makeStore(opts: { failNames?: string[]; delay?: number } = {}) {
  const bitmaps: FakeBitmap[] = []
  let running = 0
  let maxRunning = 0
  const decoder: Decoder = async (f) => {
    running++
    maxRunning = Math.max(maxRunning, running)
    await new Promise((r) => setTimeout(r, opts.delay ?? 1))
    running--
    if (opts.failNames?.includes(f.name)) throw new Error('decode failed')
    const b = new FakeBitmap()
    bitmaps.push(b)
    return { preview: b as unknown as ImageBitmap }
  }
  return { store: new ImportSessionStore(decoder), bitmaps, maxRunning: () => maxRunning }
}

describe('画像形式の判定', () => {
  it.each([
    ['JPEG', JPEG, 'jpeg'],
    ['PNG', PNG, 'png'],
    ['WebP', WEBP, 'webp'],
    ['HEIC', HEIC, 'heic'],
    ['PDF', ascii('%PDF-1.7 abcdef'), 'unknown'],
    ['空', [], 'unknown'],
  ])('%s', (_, bytes, expected) => {
    expect(detectFormat(new Uint8Array(bytes as number[]))).toBe(expected)
  })
})

describe('取り込みセッション（一時データ）', () => {
  it('複数の写真を1枚ずつ読み込み、失敗を個別に表示する', async () => {
    const { store, maxRunning } = makeStore({ failNames: ['broken.jpg', 'd.heic'] })
    store.addFiles([
      file('a.jpg', JPEG),
      file('b.png', PNG),
      file('c.webp', WEBP),
      file('d.heic', HEIC),
      file('e.pdf', ascii('%PDF-1.7 abcdef')),
      file('broken.jpg', JPEG),
      new File([], 'empty.jpg'),
    ])
    await store.whenIdle()
    const st = Object.fromEntries(store.getSnapshot().items.map((i) => [i.fileName, i]))
    expect(st['a.jpg'].status).toBe('ok')
    expect(st['b.png'].status).toBe('ok')
    expect(st['c.webp'].status).toBe('ok')
    expect(st['d.heic'].error).toMatch(/HEIC\/HEIF として開けません/)
    expect(st['e.pdf'].error).toMatch(/対応していない形式/)
    expect(st['broken.jpg'].error).toMatch(/壊れている/)
    expect(st['empty.jpg'].error).toMatch(/空/)
    expect(maxRunning()).toBe(1)
    // HEIC はブラウザが開ければ受け付ける
    const { store: s2 } = makeStore()
    s2.addFiles([file('ok.heic', HEIC)])
    await s2.whenIdle()
    expect(s2.getSnapshot().items[0]).toMatchObject({ status: 'ok', format: 'heic' })
    // 失敗した写真は File を保持しない
    expect(store.heldCounts()).toEqual({ files: 3, previews: 3 })
  })

  it('同じファイルを二重に選ぶとエラーになる', async () => {
    const { store } = makeStore()
    const f = file('a.jpg', JPEG)
    store.addFiles([f])
    store.addFiles([f])
    await store.whenIdle()
    const items = store.getSnapshot().items
    expect(items.map((i) => i.status)).toEqual(['ok', 'error'])
  })

  it('失敗した写真だけを外して、選び直せる', async () => {
    const failNames = ['bad.jpg']
    const { store } = makeStore({ failNames })
    store.addFiles([file('ok.jpg', JPEG), file('bad.jpg', JPEG)])
    await store.whenIdle()
    store.removeFailed()
    failNames.length = 0 // 選び直した正常なファイル
    store.addFiles([file('bad.jpg', JPEG, 100, 2)])
    await store.whenIdle()
    expect(store.getSnapshot().items.map((i) => [i.fileName, i.status])).toEqual([
      ['ok.jpg', 'ok'],
      ['bad.jpg', 'ok'],
    ])
  })

  it('キャンセルするとプレビューを閉じ、写真の参照を外す', async () => {
    const { store, bitmaps } = makeStore()
    store.addFiles([file('a.jpg', JPEG), file('b.jpg', JPEG, 120)])
    await store.whenIdle()
    store.release()
    expect(bitmaps.every((b) => b.closed)).toBe(true)
    expect(store.heldCounts()).toEqual({ files: 0, previews: 0 })
    expect(store.getSnapshot()).toEqual({ active: false, items: [], savedSessionId: null, checks: {} })
  })

  it('読み込み途中でキャンセルしても、後から届いたプレビューは閉じられる', async () => {
    const { store, bitmaps } = makeStore({ delay: 20 })
    store.addFiles([file('a.jpg', JPEG), file('b.jpg', JPEG, 120)])
    await new Promise((r) => setTimeout(r, 5))
    store.release()
    await new Promise((r) => setTimeout(r, 60))
    expect(bitmaps.every((b) => b.closed)).toBe(true)
    expect(store.heldCounts()).toEqual({ files: 0, previews: 0 })
  })

  it('1枚を外すと、そのプレビューを閉じる', async () => {
    const { store, bitmaps } = makeStore()
    store.addFiles([file('a.jpg', JPEG)])
    await store.whenIdle()
    store.remove(store.getSnapshot().items[0].id)
    expect(bitmaps[0].closed).toBe(true)
  })
})

describe('取り込み結果の保存', () => {
  beforeEach(async () => {
    await closeDB()
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME)
      req.onsuccess = () => resolve()
    })
  })

  const meta = { groupNumber: 'A-3', destinationName: '訪問先A', visitDate: '2026-12-01' }

  it('入力の確認', () => {
    expect(validateMeta(meta)).toEqual([])
    expect(validateMeta({ groupNumber: ' ', destinationName: '', visitDate: '' })).toHaveLength(3)
  })

  it('成功した写真だけを保存し、写真本体は保存しない', async () => {
    const { store } = makeStore({ failNames: ['bad.jpg'] })
    store.addFiles([file('a.jpg', JPEG), file('b.jpg', JPEG, 150), file('bad.jpg', JPEG)])
    await store.whenIdle()
    const { analysisIdByItem } = await saveImport(meta, store.getSnapshot().items)
    expect(analysisIdByItem.size).toBe(2)
    const data = await loadAll()
    expect(data.sessions[0].photoCount).toBe(2)
    expect(data.analyses.map((a) => a.fileName).sort()).toEqual(['a.jpg', 'b.jpg'])
    const json = JSON.stringify(data)
    expect(json).not.toMatch(/data:|blob:/)
    for (const a of data.analyses)
      for (const v of Object.values(a)) expect(v instanceof Blob || v instanceof ArrayBuffer).toBe(false)
  })

  it('同じグループの再取り込みは同じグループ・訪問先を使い、別の訪問先は新しく登録する', async () => {
    const { store } = makeStore()
    store.addFiles([file('a.jpg', JPEG)])
    await store.whenIdle()
    const items = store.getSnapshot().items
    await saveImport(meta, items)
    await saveImport({ ...meta, groupNumber: 'Ａ-3 ' }, items) // 全角・空白は同じ番号として扱う
    await saveImport({ ...meta, destinationName: '訪問先B' }, items)
    expect(await countAll()).toMatchObject({ groups: 1, visits: 2, sessions: 3, analyses: 3 })
  })

  it('読み込めた写真がなければ保存しない', async () => {
    await expect(saveImport(meta, [])).rejects.toThrow()
    expect((await countAll()).sessions).toBe(0)
  })
})
