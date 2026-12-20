import { formatDateTime } from '../format'
import { REVIEW_STATUS_LABEL, type TeacherReview } from '../db/types'

/** 判定の変更履歴（新しい順） */
export function ReviewHistory({ reviews }: { reviews: TeacherReview[] }) {
  if (reviews.length < 2) return null
  const sorted = [...reviews].sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt))
  return (
    <details>
      <summary>判定の履歴（{sorted.length}件）</summary>
      <ul className="history-list">
        {sorted.map((r) => (
          <li key={r.reviewId}>
            <strong>{REVIEW_STATUS_LABEL[r.reviewStatus]}</strong>
            <span className="muted small">　{formatDateTime(r.reviewedAt)}</span>
            {r.comment && <div className="small">{r.comment}</div>}
          </li>
        ))}
      </ul>
    </details>
  )
}
