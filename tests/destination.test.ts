import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDB, DB_NAME } from '../src/db/db'
import { loadAll } from '../src/db/repo'
import { createSampleData } from '../src/db/sampleData'
import { summarizeAiMeta } from '../src/checks/runner'

vi.mock('../src/visit/ocr', () => ({
  createOcr: async () => ({
    read: async () => ({ text: 'ようこそ みどり科学館 ン い', clearText: 'ようこそ みどり科学館', dropped: 2, ms: 10 }),
    close: async () => {},
  }),
}))
vi.mock('../src/visit/photo', () => ({
  openPhoto: async () => ({ format: 'JPEG', phash: '0'.repeat(16), image: { close: () => {} } }),
}))
vi.mock('../src/visit/wiki', () => ({
  fetchPlace: vi.fn(async (name: string) => ({
    query: name,
    title: 'みどり科学館',
    pageUrl: 'https://ja.wikipedia.org/wiki/x',
    coordinates: null,
    images: [{ title: 'a.jpg', thumbUrl: 'https://thumb.wikimedia.org/a.jpg', pageUrl: 'https://commons.wikimedia.org/wiki/File:a.jpg', license: 'CC BY 4.0', artist: '' }],
    fetchedAt: '2026-12-21T00:00:00.000Z',
  })),
  hashPublicImage: vi.fn(async () => '0'.repeat(15) + '3'),
}))

const { runDestinationCheck } = await import('../src/visit/check')
const wiki = await import('../src/visit/wiki')

beforeEach(async () => {
  await closeDB()
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
})
afterEach(() => vi.clearAllMocks())

describe('訪問先照合（本体）', () => {
  it('結果と出典・取得日時を保存し、読み取った文字は保存しない', async () => {
    await createSampleData()
    const [a, b] = (await loadAll()).analyses
    const file = new File([new Uint8Array(4)], 'x.jpg')
    const r = await runDestinationCheck(
      'みどり科学館',
      [
        { analysisId: a.analysisId, getFile: () => file },
        { analysisId: b.analysisId, getFile: () => null },
      ],
      () => {},
      () => false,
    )
    expect(r.done).toBe(1)
    expect(wiki.fetchPlace).toHaveBeenCalledWith('みどり科学館')
    const after = await loadAll()
    const sa = after.analyses.find((x) => x.analysisId === a.analysisId)!
    expect(sa.destinationResult.status).toBe('done')
    expect(sa.destination).toMatchObject({
      verdict: 'several',
      text: 'full',
      reuseDistance: 2,
      articleUrl: 'https://ja.wikipedia.org/wiki/x',
      imagePageUrl: 'https://commons.wikimedia.org/wiki/File:a.jpg',
      fetchedAt: '2026-12-21T00:00:00.000Z',
    })
    expect(sa.destinationResult.summary).toContain('流用の可能性')
    expect(JSON.stringify(after)).not.toContain('ようこそ')
    const sb = after.analyses.find((x) => x.analysisId === b.analysisId)!
    expect(sb.destinationResult.status).toBe('error')
  })

  it('公開情報が取れなくても文字読み取りは続ける', async () => {
    vi.mocked(wiki.fetchPlace).mockRejectedValueOnce(new Error('offline'))
    await createSampleData()
    const [a] = (await loadAll()).analyses
    const r = await runDestinationCheck('みどり科学館', [{ analysisId: a.analysisId, getFile: () => new File([], 'x') }], () => {}, () => false)
    expect(r.placeError).toContain('offline')
    const sa = (await loadAll()).analyses.find((x) => x.analysisId === a.analysisId)!
    expect(sa.destination).toMatchObject({ text: 'full', reuseDistance: null, articleTitle: null })
  })
})

describe('AI編集・生成の記録の要約', () => {
  it('断定しない表現で、記録なしは証明にならないと書く', () => {
    expect(summarizeAiMeta({ digitalSource: 'composite', c2pa: true, hints: [] })).toContain('編集・合成の記録あり')
    expect(summarizeAiMeta({ digitalSource: 'none', c2pa: false, hints: [] })).toContain('証明にはなりません')
    expect(summarizeAiMeta({ digitalSource: 'none', c2pa: true, hints: [] })).toContain('C2PA')
  })
})

describe('エラーの表示', async () => {
  const { errorMessage } = await import('../src/errors')
  it('容量不足・通信エラーを日本語で示す', () => {
    expect(errorMessage(new DOMException('', 'QuotaExceededError'))).toContain('保存容量が足りません')
    expect(errorMessage(new TypeError('Failed to fetch'))).toContain('インターネットに接続できませんでした')
    expect(errorMessage(new Error(''))).toBe('不明なエラー（Error）')
  })
})
