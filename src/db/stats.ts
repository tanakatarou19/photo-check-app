import type { AllData } from './repo'
import type { ReviewStatus, TeacherReview } from './types'

export type ReviewKey = ReviewStatus | 'unreviewed'

/** 写真ごとの最新判定を求める */
export function latestReviewByAnalysis(
  reviews: TeacherReview[],
): Map<string, TeacherReview> {
  const map = new Map<string, TeacherReview>()
  for (const r of reviews) {
    if (!r.analysisId) continue
    const cur = map.get(r.analysisId)
    if (!cur || cur.reviewedAt < r.reviewedAt) map.set(r.analysisId, r)
  }
  return map
}

export type Summary = {
  sessionCount: number
  photoCount: number
  byReview: Record<ReviewKey, number>
  lastImportedAt: string | null
}

export function summarize(data: AllData): Summary {
  const latest = latestReviewByAnalysis(data.reviews)
  const byReview: Record<ReviewKey, number> = {
    unreviewed: 0,
    confirmed: 0,
    recheck: 0,
    deficient: 0,
  }
  for (const a of data.analyses) {
    byReview[latest.get(a.analysisId)?.reviewStatus ?? 'unreviewed']++
  }
  const lastImportedAt =
    data.sessions.map((s) => s.importedAt).sort().at(-1) ?? null
  return {
    sessionCount: data.sessions.length,
    photoCount: data.analyses.length,
    byReview,
    lastImportedAt,
  }
}

export type GroupedRow = { key: string; label: string; photos: number } & Record<
  ReviewKey,
  number
>

/** 写真を指定の軸でまとめ、判定ごとの件数を数える */
export function groupPhotos(
  data: AllData,
  axis: 'group' | 'visit' | 'date',
): GroupedRow[] {
  const latest = latestReviewByAnalysis(data.reviews)
  const sessions = new Map(data.sessions.map((s) => [s.sessionId, s]))
  const groups = new Map(data.groups.map((g) => [g.groupId, g]))
  const visits = new Map(data.visits.map((v) => [v.visitId, v]))
  const rows = new Map<string, GroupedRow>()

  for (const a of data.analyses) {
    const s = sessions.get(a.sessionId)
    if (!s) continue
    const v = visits.get(s.visitId)
    const g = groups.get(s.groupId)
    let key: string
    let label: string
    if (axis === 'group') {
      key = s.groupId
      label = `グループ ${g?.groupNumber ?? '?'}`
    } else if (axis === 'visit') {
      key = s.visitId
      label = `${v?.destinationName ?? '?'}（グループ ${g?.groupNumber ?? '?'}）`
    } else {
      key = v?.visitDate ?? '?'
      label = v?.visitDate ?? '?'
    }
    const row =
      rows.get(key) ??
      ({ key, label, photos: 0, unreviewed: 0, confirmed: 0, recheck: 0, deficient: 0 } as GroupedRow)
    row.photos++
    row[latest.get(a.analysisId)?.reviewStatus ?? 'unreviewed']++
    rows.set(key, row)
  }
  return [...rows.values()].sort((a, b) => a.label.localeCompare(b.label, 'ja'))
}
