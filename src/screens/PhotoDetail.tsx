import { Async } from '../components/Async'
import { Thumb } from '../components/Thumb'
import { importSession } from '../import/session'
import { useImportSession } from '../import/useImportSession'
import { formatBytes, formatDateTime } from '../format'
import { getAnalysis, getLatestReview } from '../db/repo'
import { CHECK_STATUS_LABEL, REVIEW_STATUS_LABEL } from '../db/types'
import { href } from '../router'
import { useAsync } from '../useAsync'

const EXIF_LABEL = { present: 'あり', absent: 'なし', unreadable: '読み取れない', unknown: '不明' }
const GPS_LABEL = { present: 'あり', absent: 'なし', unknown: '不明' }

export function PhotoDetail({ analysisId }: { analysisId: string }) {
  useImportSession()
  const preview = importSession.getPreviewByAnalysis(analysisId)
  const { state } = useAsync(
    async () => ({
      analysis: await getAnalysis(analysisId),
      review: await getLatestReview(analysisId),
    }),
    analysisId,
  )
  return (
    <section>
      <Async state={state}>
        {({ analysis: a, review }) => {
          if (!a) return <p className="error">この写真の記録は見つかりません。</p>
          return (
            <>
              <a href={href({ name: 'session', sessionId: a.sessionId })} className="back">
                ← 写真一覧へ戻る
              </a>
              <h1>{a.fileName}</h1>
              {preview ? (
                <div className="preview">
                  <Thumb bitmap={preview} label={`${a.fileName} のプレビュー（縮小）`} />
                  <small>取り込みセッション中だけの縮小表示です</small>
                </div>
              ) : (
                <div className="preview" aria-label="写真プレビュー">
                  写真は保存していないため表示できません
                  <small>（取り込みセッション中だけ表示します）</small>
                </div>
              )}

              <h2>基本情報・EXIF</h2>
              <dl className="dl">
                <dt>形式</dt>
                <dd>{a.fileType}</dd>
                <dt>サイズ</dt>
                <dd>{formatBytes(a.fileSize)}</dd>
                <dt>縦横</dt>
                <dd>{a.width && a.height ? `${a.width} × ${a.height}` : '—'}</dd>
                <dt>EXIF</dt>
                <dd>{EXIF_LABEL[a.exifStatus]}</dd>
                <dt>撮影日時</dt>
                <dd>{a.capturedAt?.replace('T', ' ') ?? '—'}</dd>
                <dt>位置情報</dt>
                <dd>{GPS_LABEL[a.gpsStatus]}</dd>
                <dt>メモ</dt>
                <dd>{a.metadataSummary ?? '—'}</dd>
              </dl>

              <h2>検査</h2>
              <dl className="dl">
                <dt>基本検査</dt>
                <dd>
                  {CHECK_STATUS_LABEL[a.basicCheckResult.status]}
                  {a.basicCheckResult.summary && <small>{a.basicCheckResult.summary}</small>}
                </dd>
                <dt>完全一致・類似</dt>
                <dd>{a.sha256 ? '計算済み' : '未計算'}</dd>
                <dt>AI検査</dt>
                <dd>{CHECK_STATUS_LABEL[a.aiResult.status]}</dd>
                <dt>訪問先照合</dt>
                <dd>{CHECK_STATUS_LABEL[a.destinationResult.status]}</dd>
              </dl>
              <div className="row">
                <button className="button" disabled>AI検査を実行</button>
                <button className="button" disabled>訪問先照合を実行</button>
              </div>
              <p className="muted small">
                検査は後の段階で実装します。検査結果は判断の参考であり、不正を断定するものではありません。
              </p>

              <h2>教員判定</h2>
              <p>
                {review
                  ? `${REVIEW_STATUS_LABEL[review.reviewStatus]}（${formatDateTime(review.reviewedAt)}）`
                  : '未確認'}
              </p>
              {review?.comment && <p className="muted">{review.comment}</p>}
            </>
          )
        }}
      </Async>
    </section>
  )
}
