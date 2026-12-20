import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { closeDB, DB_NAME, getDB, STORE_NAMES } from '../src/db/db'
import {
  countAll,
  deleteAllData,
  deleteSampleData,
  getLatestReview,
  listAnalysesBySession,
  listSessions,
  loadAll,
  putReview,
  updateSampleReviews,
} from '../src/db/repo'
import { createSampleData } from '../src/db/sampleData'
import { groupPhotos, summarize } from '../src/db/stats'

beforeEach(async () => {
  await closeDB()
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
})

describe('IndexedDB の基本構造', () => {
  it('5つの保存先が作られる', async () => {
    const db = await getDB()
    expect([...db.objectStoreNames].sort()).toEqual([...STORE_NAMES].sort())
  })

  it('仮データを保存して読み込める', async () => {
    await createSampleData()
    const counts = await countAll()
    expect(counts).toEqual({ groups: 2, visits: 3, sessions: 3, analyses: 9, reviews: expect.any(Number) })
    const sessions = await listSessions()
    expect(sessions).toHaveLength(3)
    const photos = await listAnalysesBySession(sessions[0].sessionId)
    expect(photos.length).toBe(sessions[0].photoCount)
  })

  it('接続を閉じて開き直してもデータが残る', async () => {
    await createSampleData()
    const before = await countAll()
    await closeDB()
    expect(await countAll()).toEqual(before)
  })

  it('仮データを更新できる（要再確認→確認済み）', async () => {
    await createSampleData()
    const before = summarize(await loadAll())
    const updated = await updateSampleReviews()
    expect(updated).toBe(before.byReview.recheck)
    const after = summarize(await loadAll())
    expect(after.byReview.recheck).toBe(0)
    expect(after.byReview.confirmed).toBe(before.byReview.confirmed + updated)
  })

  it('判定を追加すると最新の判定が返る', async () => {
    await createSampleData()
    const [s] = await listSessions()
    const [a] = await listAnalysesBySession(s.sessionId)
    await new Promise((r) => setTimeout(r, 5))
    await putReview({ analysisId: a.analysisId, sessionId: s.sessionId, reviewStatus: 'deficient', comment: 'テスト' })
    expect((await getLatestReview(a.analysisId))?.reviewStatus).toBe('deficient')
  })

  it('仮データだけを削除し、それ以外は残す', async () => {
    await createSampleData()
    const [s] = await listSessions()
    const [a] = await listAnalysesBySession(s.sessionId)
    await putReview({ analysisId: a.analysisId, sessionId: s.sessionId, reviewStatus: 'confirmed' })
    await deleteSampleData()
    const counts = await countAll()
    expect(counts).toEqual({ groups: 0, visits: 0, sessions: 0, analyses: 0, reviews: 1 })
  })

  it('全データを削除できる', async () => {
    await createSampleData()
    await deleteAllData()
    const counts = await countAll()
    expect(Object.values(counts).every((n) => n === 0)).toBe(true)
  })

  it('保存データに写真本体（Blob・File・ArrayBuffer・data URL）が含まれない', async () => {
    await createSampleData()
    const data = await loadAll()
    const check = (v: unknown, path: string) => {
      expect(v instanceof Blob, path).toBe(false)
      expect(v instanceof ArrayBuffer, path).toBe(false)
      expect(ArrayBuffer.isView(v), path).toBe(false)
      if (typeof v === 'string') expect(v.startsWith('data:') || v.startsWith('blob:'), path).toBe(false)
      if (v && typeof v === 'object') for (const [k, c] of Object.entries(v)) check(c, `${path}.${k}`)
    }
    check(data, 'data')
  })
})

describe('集計', () => {
  it('ホームの件数とグループ別集計が一致する', async () => {
    await createSampleData()
    const data = await loadAll()
    const s = summarize(data)
    const rows = groupPhotos(data, 'group')
    expect(rows.reduce((n, r) => n + r.photos, 0)).toBe(s.photoCount)
    expect(rows.reduce((n, r) => n + r.unreviewed, 0)).toBe(s.byReview.unreviewed)
    expect(groupPhotos(data, 'visit')).toHaveLength(3)
    expect(groupPhotos(data, 'date').map((r) => r.label)).toEqual(['2026-11-10', '2026-11-11'])
  })
})
