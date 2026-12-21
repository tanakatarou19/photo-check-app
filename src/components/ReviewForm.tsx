import { errorMessage } from '../errors'
import { useId, useState } from 'react'
import { COMMENT_MAX } from '../db/repo'
import { REVIEW_STATUS_LABEL, type ReviewStatus } from '../db/types'

const STATUSES: ReviewStatus[] = ['confirmed', 'recheck', 'deficient']

type Props = {
  /** 登録ボタンの文言 */
  submitLabel: string
  disabled?: boolean
  onSubmit: (status: ReviewStatus, comment: string) => Promise<void>
}

/** 教員判定の入力（確認済み・要再確認・不備あり＋コメント） */
export function ReviewForm({ submitLabel, disabled, onSubmit }: Props) {
  const [status, setStatus] = useState<ReviewStatus | null>(null)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const name = useId()
  const commentId = useId()

  const submit = async () => {
    if (!status) return
    setBusy(true)
    setMessage('')
    try {
      await onSubmit(status, comment)
      setMessage(`「${REVIEW_STATUS_LABEL[status]}」を登録しました。`)
      setComment('')
      setStatus(null)
    } catch (e) {
      setMessage(`登録できませんでした：${errorMessage(e)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="form review-form">
      <div className="row" role="radiogroup" aria-label="判定">
        {STATUSES.map((s) => (
          <label key={s} className={status === s ? `chip active ${s}` : 'chip'}>
            <input type="radio" name={name} checked={status === s} onChange={() => setStatus(s)} disabled={disabled || busy} />
            {REVIEW_STATUS_LABEL[s]}
          </label>
        ))}
      </div>
      <label htmlFor={commentId}>コメント（任意）</label>
      <textarea
        id={commentId}
        value={comment}
        maxLength={COMMENT_MAX}
        rows={2}
        onChange={(e) => setComment(e.target.value)}
        disabled={disabled || busy}
      />
      <p className="muted small">生徒の氏名など、個人が分かる内容は書かないでください。</p>
      <button className="button primary" disabled={disabled || busy || !status} onClick={() => void submit()}>
        {submitLabel}
      </button>
      {message && (
        <p className="small" role="status">
          {message}
        </p>
      )}
    </div>
  )
}
