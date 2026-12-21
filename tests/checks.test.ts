import 'fake-indexeddb/auto'
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { findMatches } from '../src/checks/compare'
import { extractExif, normalizeExifDate } from '../src/checks/exif'
import { sha256Hex } from '../src/checks/hash'
import { orientSquare } from '../src/checks/orientation'
import { hammingDistance, phashFromGray, PHASH_INPUT } from '../src/checks/phash'
import { saveBasicResult, type BasicResult } from '../src/checks/runner'
import { closeDB, DB_NAME, getDB } from '../src/db/db'
import type { PhotoAnalysis } from '../src/db/types'
import { ImportSessionStore, type Decoder } from '../src/import/session'

const fixture = (name: string) => {
  const b = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', name))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}

const N = PHASH_INPUT
function pattern(seed: number, fn?: (v: number, x: number, y: number) => number): Float64Array {
  // 疑似乱数で作った滑らかな模様
  const g = new Float64Array(N * N)
  let s = seed
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  const waves = Array.from({ length: 6 }, () => [rnd() * 4, rnd() * 4, rnd() * 6, rnd() * 60])
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let v = 128
      for (const [fx, fy, ph, amp] of waves) v += amp * Math.sin((fx * x + fy * y) / 5 + ph)
      g[y * N + x] = fn ? fn(v, x, y) : v
    }
  return g
}

describe('pHash', () => {
  it('同じ画像は違い 0、明るさ・コントラストの変更でもほぼ同じ', () => {
    const base = phashFromGray(pattern(1))
    expect(hammingDistance(base, phashFromGray(pattern(1)))).toBe(0)
    expect(hammingDistance(base, phashFromGray(pattern(1, (v) => v * 0.8 + 30)))).toBeLessThanOrEqual(2)
  })

  it('小さなノイズでは違いが小さく、別の画像では大きい', () => {
    let s = 7
    const noise = () => ((s = (s * 69069 + 1) & 0xffff) / 0xffff - 0.5) * 10
    const base = phashFromGray(pattern(1))
    expect(hammingDistance(base, phashFromGray(pattern(1, (v) => v + noise())))).toBeLessThanOrEqual(6)
    const others = [2, 3, 4, 5, 6].map((k) => hammingDistance(base, phashFromGray(pattern(k))))
    expect(Math.min(...others)).toBeGreaterThan(14)
  })

  it('16桁の16進文字列になる', () => {
    expect(phashFromGray(pattern(9))).toMatch(/^[0-9a-f]{16}$/)
    expect(hammingDistance('0000000000000000', 'ffffffffffffffff')).toBe(64)
  })
})

describe('向き（Orientation）', () => {
  const map = (src: Float64Array, f: (x: number, y: number) => [number, number]) => {
    const out = new Float64Array(N * N)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const [sx, sy] = f(x, y)
      out[y * N + x] = src[sy * N + sx]
    }
    return out
  }
  const m = N - 1
  // 表示用の画像 D から、各向きで保存された元データ R を作る（R を表示用に直すと D になるはず）
  const raws: Record<number, (d: Float64Array) => Float64Array> = {
    2: (d) => map(d, (x, y) => [m - x, y]),
    3: (d) => map(d, (x, y) => [m - x, m - y]),
    4: (d) => map(d, (x, y) => [x, m - y]),
    5: (d) => map(d, (x, y) => [y, x]),
    6: (d) => map(d, (x, y) => [m - y, x]), // D を左に90度回したもの
    7: (d) => map(d, (x, y) => [m - y, m - x]),
    8: (d) => map(d, (x, y) => [y, m - x]), // D を右に90度回したもの
  }
  it.each([2, 3, 4, 5, 6, 7, 8])('向き %i を戻すと元の画像と同じ pHash になる', (o) => {
    const d = pattern(3)
    const r = raws[o](d)
    expect(hammingDistance(phashFromGray(orientSquare(r, o)), phashFromGray(d))).toBe(0)
  })
})

describe('EXIF', () => {
  it('撮影日時・機種・ソフト・位置情報を読む', () => {
    const info = extractExif(fixture('with-exif.jpg'))
    expect(info).toMatchObject({
      status: 'present',
      capturedAt: '2026-11-10 09:15:30',
      modifiedAt: '2026-11-10 12:00:00',
      make: 'TestMaker',
      model: 'TestCam 1',
      software: 'TestEditor 2.0',
    })
    expect(info.gps?.latitude).toBeCloseTo(35.5, 3)
    expect(info.gps?.longitude).toBeCloseTo(135.25, 3)
  })

  it('EXIF がない写真は「なし」、壊れたデータは「取得不能」か「なし」', () => {
    expect(extractExif(fixture('no-exif.jpg')).status).toBe('absent')
    expect(extractExif(fixture('no-exif.png')).status).toBe('absent')
    expect(['absent', 'unreadable']).toContain(extractExif(new Uint8Array([1, 2, 3]).buffer).status)
  })

  it('日付の書式をそろえる', () => {
    expect(normalizeExifDate('2026:11:10 09:15:30')).toBe('2026-11-10 09:15:30')
    expect(normalizeExifDate('0000:00:00 00:00:00')).toBeNull()
    expect(normalizeExifDate('abc')).toBeNull()
  })
})

describe('SHA-256', () => {
  it('既知の値と一致する', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc').buffer as ArrayBuffer)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })
})

const analysis = (id: string, sha: string | null, ph: string | null, extra: Partial<PhotoAnalysis> = {}): PhotoAnalysis => ({
  analysisId: id, sessionId: 's1', fileName: `${id}.jpg`, fileType: 'image/jpeg', fileSize: 1, width: 1, height: 1,
  sha256: sha, perceptualHash: ph, exifStatus: 'present', capturedAt: null, gpsStatus: 'absent', metadataSummary: null,
  basicCheckResult: { status: 'done' }, aiResult: { status: 'not_run' }, destinationResult: { status: 'not_run' },
  analyzedAt: null, modelVersion: null, ...extra,
})

describe('同一・類似候補', () => {
  it('SHA-256 一致は同一候補、pHash が近いものは類似候補、自分自身と仮データは除く', () => {
    const t = analysis('t', 'aaa', '0000000000000000')
    const all = [
      t,
      analysis('same', 'aaa', '0000000000000000'),
      analysis('near', 'bbb', '000000000000000f'), // 違い 4
      analysis('far', 'ccc', 'ffffffffffff0000'), // 違い 48
      analysis('sample', 'aaa', '0000000000000000', { isSample: true }),
      analysis('nohash', null, null),
    ]
    const m = findMatches(t, all)
    expect(m.map((x) => [x.analysis.analysisId, x.kind, x.distance])).toEqual([
      ['same', 'exact', 0],
      ['near', 'similar', 4],
    ])
  })
})

describe('検査結果の保存', () => {
  beforeEach(async () => {
    await closeDB()
    await new Promise<void>((r) => {
      const req = indexedDB.deleteDatabase(DB_NAME)
      req.onsuccess = () => r()
    })
  })

  it('緯度・経度は保存せず「あり」だけを記録する', async () => {
    const db = await getDB()
    await db.put('analyses', analysis('a1', null, null, { basicCheckResult: { status: 'not_run' }, gpsStatus: 'unknown' }))
    const r: BasicResult = {
      sha256: 'x'.repeat(64), perceptualHash: '0123456789abcdef', width: 4000, height: 3000, errors: [],
      exif: { status: 'present', capturedAt: '2026-11-10 09:15:30', modifiedAt: null, make: 'M', model: 'X', software: null, gps: { latitude: 35.5, longitude: 135.25 }, orientation: 1 },
      aiMeta: { digitalSource: 'composite', c2pa: true, hints: ['x'] },
    }
    const saved = await saveBasicResult('a1', r)
    expect(saved.gpsStatus).toBe('present')
    expect(saved.aiMeta).toEqual({ digitalSource: 'composite', c2pa: true })
    expect(saved.aiResult).toMatchObject({ status: 'done', summary: 'AIによる編集・合成の記録あり' })
    expect(saved.basicCheckResult.status).toBe('done')
    const json = JSON.stringify(await db.getAll('analyses'))
    expect(json).not.toMatch(/35\.5|135\.25|latitude|longitude/)
  })
})

describe('検査の実行と中断', () => {
  const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]
  const file = (name: string) => new File([new Uint8Array([...JPEG, ...new Array(50).fill(0)])], name, { lastModified: name.length })
  const decoder: Decoder = async () => ({ preview: { close() {}, width: 1, height: 1 } as unknown as ImageBitmap })

  it('1枚ずつ検査し、位置情報はメモリ上だけに置く。終了すると消える', async () => {
    const store = new ImportSessionStore(decoder)
    store.addFiles([file('a.jpg'), file('bb.jpg')])
    await store.whenIdle()
    const ids = store.getSnapshot().items.map((i) => i.id)
    store.markSaved('s1', new Map([[ids[0], 'A'], [ids[1], 'B']]))
    let running = 0
    let max = 0
    await store.runChecks(async (analysisId) => {
      running++
      max = Math.max(max, running)
      await new Promise((r) => setTimeout(r, 2))
      running--
      if (analysisId === 'B') throw new Error('x')
      return { gps: { latitude: 1, longitude: 2 } }
    })
    expect(max).toBe(1)
    expect(store.getSnapshot().checks).toEqual({ A: 'done', B: 'error' })
    expect(store.getGps('A')).toEqual({ latitude: 1, longitude: 2 })
    store.release()
    expect(store.getGps('A')).toBeNull()
  })

  it('検査の途中で終了すると、未完了の写真を中断として知らせる', async () => {
    const store = new ImportSessionStore(decoder)
    store.addFiles([file('a.jpg'), file('bb.jpg')])
    await store.whenIdle()
    const ids = store.getSnapshot().items.map((i) => i.id)
    store.markSaved('s1', new Map([[ids[0], 'A'], [ids[1], 'B']]))
    let interrupted: string[] = []
    store.onInterrupted = (x) => (interrupted = x)
    const p = store.runChecks(() => new Promise((r) => setTimeout(() => r({ gps: null }), 30)))
    await new Promise((r) => setTimeout(r, 5))
    store.release()
    await p
    expect(interrupted.sort()).toEqual(['A', 'B'])
  })
})

import { findAiMetadata } from '../src/checks/aiMeta'

describe('AI編集の記録', () => {
  const buf = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer
  it('IPTC DigitalSourceType と C2PA を見つける', () => {
    expect(findAiMetadata(buf('xx<Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</x>'))).toMatchObject({ digitalSource: 'generated', c2pa: false })
    expect(findAiMetadata(buf('..compositeWithTrainedAlgorithmicMedia..')).digitalSource).toBe('composite')
    expect(findAiMetadata(buf('\0\0\0\x20jumd\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\x03c2pa\0')).c2pa).toBe(true)
    expect(findAiMetadata(buf('ordinary jpeg data c2pa jumbled'))).toEqual({ digitalSource: 'none', c2pa: false, hints: [] })
  })
  it('普通の写真では何も見つからない', () => {
    expect(findAiMetadata(fixture('with-exif.jpg')).digitalSource).toBe('none')
  })
})
