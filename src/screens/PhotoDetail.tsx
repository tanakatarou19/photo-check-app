import { findMatches, nearest, SIMILAR_THRESHOLD } from '../checks/compare'

const TEXT_LABEL = { full: '訪問先名らしき文字あり', partial: '訪問先名の一部らしき文字あり', none: '見つからず', unread: '読み取りできず' }
import { Async } from '../components/Async'
import { BasicCheckLimits } from '../components/Limits'
import { Thumb } from '../components/Thumb'
import { FileName } from '../components/FileName'
import { formatBytes, formatDateTime } from '../format'
import { loadAll, putReview } from '../db/repo'
import { ReviewForm } from '../components/ReviewForm'
import { ReviewHistory } from '../components/ReviewHistory'
import { latestReviewByAnalysis } from '../db/stats'
import { CHECK_STATUS_LABEL, REVIEW_STATUS_LABEL } from '../db/types'
import { importSession } from '../import/session'
import { useImportSession } from '../import/useImportSession'
import { href } from '../router'
import { useAsync } from '../useAsync'

const EXIF_LABEL = { present: 'あり', absent: 'なし', unreadable: '取得不能', unknown: '未検査' }
const GPS_LABEL = { present: 'あり', absent: 'なし', unknown: '不明' }

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a
}
function aspect(w: number | null, h: number | null): string {
  if (!w || !h) return '—'
  const g = gcd(w, h)
  const r = (w / h).toFixed(2)
  return w / g <= 50 ? `${w / g}:${h / g}（${r}）` : r
}

export function PhotoDetail({ analysisId }: { analysisId: string }) {
  const temp = useImportSession()
  const live = temp.checks[analysisId]
  const { state, reload } = useAsync(loadAll, `${analysisId}:${live ?? ''}`)
  const preview = importSession.getPreviewByAnalysis(analysisId)
  const gps = importSession.getGps(analysisId)

  return (
    <section>
      <Async state={state}>
        {(data) => {
          const a = data.analyses.find((x) => x.analysisId === analysisId)
          if (!a) return <p className="error">この写真の記録は見つかりません。</p>
          const review = latestReviewByAnalysis(data.reviews).get(analysisId)
          const done = a.basicCheckResult.status === 'done'
          const matches = done ? findMatches(a, data.analyses) : []
          const near = done ? nearest(a, data.analyses) : null
          const sessions = new Map(data.sessions.map((s) => [s.sessionId, s]))
          const groups = new Map(data.groups.map((g) => [g.groupId, g]))
          const visits = new Map(data.visits.map((v) => [v.visitId, v]))
          const where = (sessionId: string) => {
            const s = sessions.get(sessionId)
            const g = s && groups.get(s.groupId)
            const v = s && visits.get(s.visitId)
            return `グループ ${g?.groupNumber ?? '?'}・${v?.destinationName ?? '?'}（${v?.visitDate ?? '?'}）`
          }
          return (
            <>
              <a href={href({ name: 'session', sessionId: a.sessionId })} className="back">
                ← 写真一覧へ戻る
              </a>
              <h1 className="file-title">{a.fileName}</h1>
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

              <h2>基本検査</h2>
              <p>
                {live === 'running' || live === 'waiting' ? '検査中…' : CHECK_STATUS_LABEL[a.basicCheckResult.status]}
                {a.basicCheckResult.summary && <small className="block muted">{a.basicCheckResult.summary}</small>}
              </p>

              <h2>同一・類似の候補</h2>
              {!done ? (
                <p className="muted">基本検査が終わると表示されます。</p>
              ) : matches.length === 0 ? (
                <p>この端末に記録された写真の中には、候補はありませんでした。</p>
              ) : (
                <ul className="list">
                  {matches.map((m) => (
                    <li key={m.analysis.analysisId}>
                      <a href={href({ name: 'photo', analysisId: m.analysis.analysisId })}>
                        <strong className="warn">
                          {m.kind === 'exact' ? '同一候補（SHA-256 が一致）' : `類似候補（違い ${m.distance} / 64）`}
                        </strong>
                        <FileName name={m.analysis.fileName} max={28} />
                        <span className="muted small">
                          {where(m.analysis.sessionId)}
                          {m.analysis.sessionId === a.sessionId && '・同じ取り込み'}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}

              {near && (
                <p className="muted small">
                  参考：pHash が最も近い記録は「<FileName name={near.analysis.fileName} max={28} />」（{where(near.analysis.sessionId)}）で、違いは{' '}
                  {near.distance} / 64 です（{SIMILAR_THRESHOLD} 以下を類似候補としています）。
                </p>
              )}

              <h2>画像の基本情報</h2>
              <dl className="dl">
                <dt>形式</dt>
                <dd>{a.fileType || '—'}</dd>
                <dt>ファイルサイズ</dt>
                <dd>{formatBytes(a.fileSize)}</dd>
                <dt>幅 × 高さ</dt>
                <dd>{a.width && a.height ? `${a.width} × ${a.height}` : '—'}</dd>
                <dt>縦横比</dt>
                <dd>{aspect(a.width, a.height)}</dd>
              </dl>

              <h2>EXIF</h2>
              <dl className="dl">
                <dt>EXIF</dt>
                <dd>{EXIF_LABEL[a.exifStatus]}</dd>
                <dt>撮影日時</dt>
                <dd>{a.exifStatus === 'present' ? (a.capturedAt ?? '記録なし') : '—'}</dd>
                <dt>ファイル内の更新日時</dt>
                <dd>{a.metadata?.modifiedAt ?? '—'}</dd>
                <dt>機種</dt>
                <dd>{[a.metadata?.make, a.metadata?.model].filter(Boolean).join(' ') || '—'}</dd>
                <dt>ソフト</dt>
                <dd>{a.metadata?.software ?? '—'}</dd>
                <dt>位置情報</dt>
                <dd>
                  {GPS_LABEL[a.gpsStatus]}
                  {a.gpsStatus === 'absent' && (
                    <small>撮影時に記録されていない場合のほか、送信時や Android の写真選択で取り除かれた場合も「なし」になります</small>
                  )}
                  {gps && (
                    <small>
                      緯度 {gps.latitude.toFixed(5)}、経度 {gps.longitude.toFixed(5)}
                      （この取り込み中だけ表示し、保存しません）
                    </small>
                  )}
                </dd>
              </dl>

              <h2>AI編集・生成の記録</h2>
              <p className={a.aiMeta && a.aiMeta.digitalSource !== 'none' ? 'warn' : undefined}>
                {a.aiResult.status === 'done' ? a.aiResult.summary : CHECK_STATUS_LABEL[a.aiResult.status]}
              </p>
              <p className="muted small">
                写真に書き込まれた記録（IPTC・C2PA）を読み取るだけです。スクリーンショットやLINEの通常画質での送信では記録が消えるため、記録がなくてもAIを使っていないとは言えません。
              </p>

              <h2>訪問先照合</h2>
              {a.destination ? (
                <dl className="dl">
                  <div className="dl-row">
                    <dt>結果</dt>
                    <dd>{a.destinationResult.summary}</dd>
                  </div>
                  <div className="dl-row">
                    <dt>看板などの文字</dt>
                    <dd>{TEXT_LABEL[a.destination.text]}</dd>
                  </div>
                  <div className="dl-row">
                    <dt>公開画像との違い</dt>
                    <dd>
                      {a.destination.reuseDistance === null ? '比較なし' : a.destination.reuseDistance}
                      {a.destination.reuseDistance !== null && a.destination.reuseDistance <= SIMILAR_THRESHOLD && (
                        <>
                          {' '}
                          <strong className="warn">流用の可能性</strong>
                        </>
                      )}
                      {a.destination.imagePageUrl && (
                        <div className="small">
                          最も近い画像：
                          <a href={a.destination.imagePageUrl} target="_blank" rel="noreferrer">
                            出典
                          </a>
                          （{a.destination.imageLicense}）
                        </div>
                      )}
                    </dd>
                  </div>
                  <div className="dl-row">
                    <dt>使った記事</dt>
                    <dd>
                      {a.destination.articleUrl ? (
                        <a href={a.destination.articleUrl} target="_blank" rel="noreferrer">
                          {a.destination.articleTitle}（Wikipedia）
                        </a>
                      ) : (
                        'なし'
                      )}
                      {a.destination.fetchedAt && <div className="muted small">取得 {formatDateTime(a.destination.fetchedAt)}</div>}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p>{a.destinationResult.status === 'error' ? a.destinationResult.summary : '未実行（取り込み画面の「訪問先照合を実行」から行います）'}</p>
              )}
              <p className="muted small">照合結果は参考情報です。施設名が写っていても、公開画像と違っていても、訪問の証明にはなりません。公開画像と違いが小さい場合は、ネット上の画像を使った可能性があります。</p>

              <BasicCheckLimits />

              <h2>教員判定</h2>
              <p>
                現在：
                <strong>
                  {review
                    ? `${REVIEW_STATUS_LABEL[review.reviewStatus]}（${formatDateTime(review.reviewedAt)}）`
                    : '未確認'}
                </strong>
              </p>
              {review?.comment && <p className="muted">{review.comment}</p>}
              <p className="muted small">検査結果は参考情報です。判定は写真や提出状況を見て、先生が決めてください。</p>
              <ReviewForm
                submitLabel={review ? '判定を変更する' : '判定を登録する'}
                onSubmit={async (reviewStatus, comment) => {
                  await putReview({ analysisId, sessionId: a.sessionId, reviewStatus, comment })
                  reload()
                }}
              />
              <ReviewHistory reviews={data.reviews.filter((r) => r.analysisId === analysisId)} />
            </>
          )
        }}
      </Async>
    </section>
  )
}
