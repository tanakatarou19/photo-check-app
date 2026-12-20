import { getDB, STORE_NAMES, STRICT, type StoreName } from './db'
import type {
  Group,
  ImportSession,
  PhotoAnalysis,
  ReviewStatus,
  TeacherReview,
  Visit,
} from './types'

export const newId = (): string => crypto.randomUUID()
export const nowIso = (): string => new Date().toISOString()

// ---- 読み込み ----

export async function listSessions(): Promise<ImportSession[]> {
  const db = await getDB()
  const all = await db.getAll('sessions')
  return all.sort((a, b) => b.importedAt.localeCompare(a.importedAt))
}

export async function getGroup(id: string): Promise<Group | undefined> {
  return (await getDB()).get('groups', id)
}

export async function getVisit(id: string): Promise<Visit | undefined> {
  return (await getDB()).get('visits', id)
}

export async function getSession(id: string): Promise<ImportSession | undefined> {
  return (await getDB()).get('sessions', id)
}

export async function getAnalysis(id: string): Promise<PhotoAnalysis | undefined> {
  return (await getDB()).get('analyses', id)
}

export async function listAnalysesBySession(
  sessionId: string,
): Promise<PhotoAnalysis[]> {
  const db = await getDB()
  const list = await db.getAllFromIndex('analyses', 'bySessionId', sessionId)
  return list.sort((a, b) => a.fileName.localeCompare(b.fileName))
}

/** 写真ごとの最新の判定 */
export async function getLatestReview(
  analysisId: string,
): Promise<TeacherReview | undefined> {
  const db = await getDB()
  const list = await db.getAllFromIndex('reviews', 'byAnalysisId', analysisId)
  return list.sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt))[0]
}

export type AllData = {
  groups: Group[]
  visits: Visit[]
  sessions: ImportSession[]
  analyses: PhotoAnalysis[]
  reviews: TeacherReview[]
}

export async function loadAll(): Promise<AllData> {
  const db = await getDB()
  const [groups, visits, sessions, analyses, reviews] = await Promise.all([
    db.getAll('groups'),
    db.getAll('visits'),
    db.getAll('sessions'),
    db.getAll('analyses'),
    db.getAll('reviews'),
  ])
  return { groups, visits, sessions, analyses, reviews }
}

export async function countAll(): Promise<Record<StoreName, number>> {
  const db = await getDB()
  const entries = await Promise.all(
    STORE_NAMES.map(async (s) => [s, await db.count(s)] as const),
  )
  return Object.fromEntries(entries) as Record<StoreName, number>
}

// ---- 書き込み ----

/** 判定を登録する。前の判定は消さずに残す（変更の履歴になる） */
export async function putReview(input: {
  analysisId: string
  sessionId: string
  reviewStatus: ReviewStatus
  comment?: string
  isSample?: boolean
}): Promise<TeacherReview> {
  const [review] = await putReviews({ ...input, targets: [input] })
  return review
}

export const COMMENT_MAX = 500

/** 複数の写真に同じ判定をまとめて登録する（写真ごとに記録する） */
export async function putReviews(input: {
  targets: { analysisId: string; sessionId: string }[]
  reviewStatus: ReviewStatus
  comment?: string
  isSample?: boolean
}): Promise<TeacherReview[]> {
  const reviewedAt = nowIso()
  const comment = (input.comment ?? '').trim().slice(0, COMMENT_MAX)
  const reviews: TeacherReview[] = input.targets.map((t) => ({
    reviewId: newId(),
    analysisId: t.analysisId,
    sessionId: t.sessionId,
    reviewStatus: input.reviewStatus,
    comment,
    reviewedAt,
    isSample: input.isSample,
  }))
  const tx = (await getDB()).transaction('reviews', 'readwrite', STRICT)
  await Promise.all(reviews.map((r) => tx.store.put(r)))
  await tx.done
  return reviews
}

// ---- 削除 ----

/** 仮データ（isSample）だけを削除する。削除した件数を返す */
export async function deleteSampleData(): Promise<number> {
  const db = await getDB()
  const tx = db.transaction(STORE_NAMES, 'readwrite', STRICT)
  let deleted = 0
  for (const name of STORE_NAMES) {
    let cursor = await tx.objectStore(name).openCursor()
    while (cursor) {
      if ((cursor.value as { isSample?: boolean }).isSample) {
        await cursor.delete()
        deleted++
      }
      cursor = await cursor.continue()
    }
  }
  await tx.done
  return deleted
}

export type DeleteResult = Record<StoreName, number>

/**
 * 選んだ取り込みと、その写真の解析結果（ハッシュ・特徴値を含む）・判定を削除する。
 * 取り込みが残らなくなった訪問先・グループも削除する。
 */
export async function deleteSessions(sessionIds: string[]): Promise<DeleteResult> {
  const db = await getDB()
  const tx = db.transaction(STORE_NAMES, 'readwrite', STRICT)
  const result: DeleteResult = { groups: 0, visits: 0, sessions: 0, analyses: 0, reviews: 0 }
  const touchedVisits = new Set<string>()
  const touchedGroups = new Set<string>()
  for (const id of new Set(sessionIds)) {
    const session = await tx.objectStore('sessions').get(id)
    if (!session) continue
    touchedVisits.add(session.visitId)
    touchedGroups.add(session.groupId)
    for (const store of ['analyses', 'reviews'] as const) {
      const keys = await tx.objectStore(store).index('bySessionId').getAllKeys(id)
      for (const k of keys) await tx.objectStore(store).delete(k)
      result[store] += keys.length
    }
    await tx.objectStore('sessions').delete(id)
    result.sessions++
  }
  for (const visitId of touchedVisits) {
    if ((await tx.objectStore('sessions').index('byVisitId').count(visitId)) > 0) continue
    await tx.objectStore('visits').delete(visitId)
    result.visits++
  }
  for (const groupId of touchedGroups) {
    if ((await tx.objectStore('sessions').index('byGroupId').count(groupId)) > 0) continue
    // 取り込みのない訪問先（登録だけのもの）もあわせて消す
    const visitKeys = await tx.objectStore('visits').index('byGroupId').getAllKeys(groupId)
    for (const k of visitKeys) await tx.objectStore('visits').delete(k)
    result.visits += visitKeys.length
    await tx.objectStore('groups').delete(groupId)
    result.groups++
  }
  await tx.done
  return result
}

/** 端末内の全データを削除する */
export async function deleteAllData(): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(STORE_NAMES, 'readwrite', STRICT)
  await Promise.all(STORE_NAMES.map((s) => tx.objectStore(s).clear()))
  await tx.done
}

/** 動作確認用：仮データの「要再確認」を「確認済み」に更新する。更新件数を返す */
export async function updateSampleReviews(): Promise<number> {
  const db = await getDB()
  const tx = db.transaction('reviews', 'readwrite', STRICT)
  let updated = 0
  let cursor = await tx.store.openCursor()
  while (cursor) {
    const r = cursor.value
    if (r.isSample && r.reviewStatus === 'recheck') {
      await cursor.update({ ...r, reviewStatus: 'confirmed', reviewedAt: nowIso() })
      updated++
    }
    cursor = await cursor.continue()
  }
  await tx.done
  return updated
}
