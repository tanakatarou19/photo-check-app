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

export async function putReview(input: {
  analysisId: string
  sessionId: string
  reviewStatus: ReviewStatus
  comment?: string
  isSample?: boolean
}): Promise<TeacherReview> {
  const review: TeacherReview = {
    reviewId: newId(),
    analysisId: input.analysisId,
    sessionId: input.sessionId,
    reviewStatus: input.reviewStatus,
    comment: input.comment ?? '',
    reviewedAt: nowIso(),
    isSample: input.isSample,
  }
  const tx = (await getDB()).transaction('reviews', 'readwrite', STRICT)
  await tx.store.put(review)
  await tx.done
  return review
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
