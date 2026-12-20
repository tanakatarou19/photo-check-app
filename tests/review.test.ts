import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { closeDB, DB_NAME } from '../src/db/db'
import { countAll, deleteSessions, getLatestReview, loadAll, putReview, putReviews, COMMENT_MAX } from '../src/db/repo'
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

describe('教員判定', () => {
  it('各判定を登録・変更でき、前の判定も履歴に残る', async () => {
    await createSampleData()
    const a = (await loadAll()).analyses[0]
    const before = (await loadAll()).reviews.filter((r) => r.analysisId === a.analysisId).length
    await putReview({ analysisId: a.analysisId, sessionId: a.sessionId, reviewStatus: 'recheck', comment: '撮影日時を確認' })
    await new Promise((r) => setTimeout(r, 5))
    await putReview({ analysisId: a.analysisId, sessionId: a.sessionId, reviewStatus: 'deficient' })
    await new Promise((r) => setTimeout(r, 5))
    await putReview({ analysisId: a.analysisId, sessionId: a.sessionId, reviewStatus: 'confirmed', comment: '  再提出で確認  ' })
    const latest = await getLatestReview(a.analysisId)
    expect(latest).toMatchObject({ reviewStatus: 'confirmed', comment: '再提出で確認' })
    const history = (await loadAll()).reviews.filter((r) => r.analysisId === a.analysisId)
    expect(history.length).toBe(before + 3)
    expect(history.some((r) => r.comment === '撮影日時を確認')).toBe(true)
  })

  it('コメントは上限の長さで切る', async () => {
    await createSampleData()
    const a = (await loadAll()).analyses[0]
    const r = await putReview({ analysisId: a.analysisId, sessionId: a.sessionId, reviewStatus: 'recheck', comment: 'あ'.repeat(COMMENT_MAX + 50) })
    expect(r.comment).toHaveLength(COMMENT_MAX)
  })

  it('まとめて登録すると写真ごとに記録され、再起動後も残り、集計と合う', async () => {
    await createSampleData()
    const data = await loadAll()
    const session = data.sessions[0]
    const photos = data.analyses.filter((a) => a.sessionId === session.sessionId)
    await new Promise((r) => setTimeout(r, 5))
    const saved = await putReviews({
      targets: photos.map((p) => ({ analysisId: p.analysisId, sessionId: session.sessionId })),
      reviewStatus: 'confirmed',
    })
    expect(saved).toHaveLength(photos.length)
    expect(new Set(saved.map((r) => r.analysisId)).size).toBe(photos.length)
    await closeDB()
    const after = await loadAll()
    for (const p of photos) expect((await getLatestReview(p.analysisId))?.reviewStatus).toBe('confirmed')
    const s = summarize(after)
    expect(s.byReview.unreviewed + s.byReview.confirmed + s.byReview.recheck + s.byReview.deficient).toBe(s.photoCount)
    const byGroup = groupPhotos(after, 'group')
    expect(byGroup.reduce((n, r) => n + r.photos, 0)).toBe(s.photoCount)
    const row = byGroup.find((r) => r.key === session.groupId)!
    expect(row.unreviewed + row.confirmed + row.recheck + row.deficient).toBe(row.photos)
  })
})

describe('選んだ取り込みの削除', () => {
  it('解析結果（ハッシュ値を含む）と判定も消え、他の取り込みは残る', async () => {
    await createSampleData()
    const data = await loadAll()
    const target = data.sessions[0]
    const rest = data.sessions.filter((s) => s.sessionId !== target.sessionId)
    const targetHashes = data.analyses.filter((a) => a.sessionId === target.sessionId).map((a) => a.sha256)
    const r = await deleteSessions([target.sessionId])
    expect(r.sessions).toBe(1)
    const after = await loadAll()
    expect(after.sessions.map((s) => s.sessionId).sort()).toEqual(rest.map((s) => s.sessionId).sort())
    expect(after.analyses.some((a) => a.sessionId === target.sessionId)).toBe(false)
    expect(after.reviews.some((x) => x.sessionId === target.sessionId)).toBe(false)
    const json = JSON.stringify(after)
    for (const h of targetHashes) if (h && !data.analyses.some((a) => a.sessionId !== target.sessionId && a.sha256 === h)) expect(json).not.toContain(h)
    expect(after.analyses.length).toBe(data.analyses.length - r.analyses)
  })

  it('取り込みが残らなくなったグループ・訪問先も消える', async () => {
    await createSampleData()
    const data = await loadAll()
    const groupId = data.sessions[0].groupId
    const ids = data.sessions.filter((s) => s.groupId === groupId).map((s) => s.sessionId)
    const r = await deleteSessions(ids)
    expect(r.groups).toBe(1)
    const after = await loadAll()
    expect(after.groups.some((g) => g.groupId === groupId)).toBe(false)
    expect(after.visits.some((v) => v.groupId === groupId)).toBe(false)
    expect(after.groups.length).toBe(data.groups.length - 1)
  })

  it('すべて選んで削除すると何も残らない', async () => {
    await createSampleData()
    const data = await loadAll()
    await deleteSessions(data.sessions.map((s) => s.sessionId))
    expect(await countAll()).toEqual({ groups: 0, visits: 0, sessions: 0, analyses: 0, reviews: 0 })
  })
})
