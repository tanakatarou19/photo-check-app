import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { findBinaryLike, isAppAsset } from '../src/audit'
import { closeDB, DB_NAME, getDB } from '../src/db/db'
import { INTERRUPTED_MESSAGE, markInterruptedChecks } from '../src/db/recovery'
import { createSampleData } from '../src/db/sampleData'
import { saveImport } from '../src/import/save'

beforeEach(async () => {
  await closeDB()
  await new Promise<void>((r) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => r()
  })
})

describe('起動時の後片付け', () => {
  it('検査が終わらないまま残った記録を「中断」にする（仮データ・完了済みは変えない）', async () => {
    await createSampleData()
    const item = (id: string) => ({ id, fileName: `${id}.jpg`, fileSize: 1, fileType: 'image/jpeg', format: 'jpeg' as const, status: 'ok' as const })
    await saveImport({ groupNumber: '1', destinationName: 'X', visitDate: '2026-12-01' }, [item('a'), item('b')])
    expect(await markInterruptedChecks()).toBe(2)
    const all = await (await getDB()).getAll('analyses')
    const real = all.filter((a) => !a.isSample)
    expect(real.every((a) => a.basicCheckResult.status === 'error' && a.basicCheckResult.summary === INTERRUPTED_MESSAGE)).toBe(true)
    expect(all.filter((a) => a.isSample).every((a) => a.basicCheckResult.status === 'done')).toBe(true)
    expect(await markInterruptedChecks()).toBe(0)
  })
})

describe('保存領域の監査', () => {
  it('写真らしいデータを見つける', () => {
    expect(findBinaryLike({ a: 1, b: 'x', c: { d: [1, 2] } })).toEqual([])
    expect(findBinaryLike({ p: new Blob(['x']) })).toEqual(['p: Blob/File'])
    expect(findBinaryLike({ p: new Uint8Array(3) })).toEqual(['p: バイナリ'])
    expect(findBinaryLike({ p: 'data:image/jpeg;base64,AAAA' })).toEqual(['p: データURL'])
    expect(findBinaryLike({ p: 'x'.repeat(20000) })).toHaveLength(1)
  })

  it('キャッシュしてよいのはアプリ資材だけ', () => {
    const base = '/photo-check-app/'
    for (const ok of ['', 'index.html', 'assets/index-AbC.js', 'assets/libheif-bundle-x.js', 'pwa-192x192.png', 'manifest.webmanifest'])
      expect(isAppAsset(base + ok, base), ok).toBe(true)
    for (const ng of ['photo.jpg', 'assets/photo.png', 'uploads/a.heic', 'licenses/x.txt'])
      expect(isAppAsset(base + ng, base), ng).toBe(false)
  })
})
