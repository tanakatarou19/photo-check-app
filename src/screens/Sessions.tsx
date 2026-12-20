import { Async } from '../components/Async'
import { Thumb } from '../components/Thumb'
import { importSession } from '../import/session'
import { useImportSession } from '../import/useImportSession'
import { formatDateTime } from '../format'
import { loadAll, type AllData } from '../db/repo'
import { latestReviewByAnalysis } from '../db/stats'
import { findMatches } from '../checks/compare'
import { BasicCheckLimits } from '../components/Limits'
import {
  CHECK_STATUS_LABEL,
  REVIEW_STATUS_LABEL,
  SESSION_STATUS_LABEL,
  type ImportSession,
} from '../db/types'
import { href } from '../router'
import { useAsync } from '../useAsync'

function sessionTitle(data: AllData, s: ImportSession) {
  const g = data.groups.find((x) => x.groupId === s.groupId)
  const v = data.visits.find((x) => x.visitId === s.visitId)
  return {
    title: `グループ ${g?.groupNumber ?? '?'}・${v?.destinationName ?? '?'}`,
    visitDate: v?.visitDate ?? '—',
  }
}

/** 提出・解析一覧（取り込みセッションの一覧） */
export function Sessions() {
  const { state } = useAsync(loadAll)
  return (
    <section>
      <h1>提出・解析一覧</h1>
      <Async state={state}>
        {(data) => {
          const sessions = [...data.sessions].sort((a, b) =>
            b.importedAt.localeCompare(a.importedAt),
          )
          if (sessions.length === 0)
            return (
              <p className="muted">
                まだデータがありません。設定画面で仮データを作ると表示を確認できます。
              </p>
            )
          return (
            <ul className="list">
              {sessions.map((s) => {
                const t = sessionTitle(data, s)
                return (
                  <li key={s.sessionId}>
                    <a href={href({ name: 'session', sessionId: s.sessionId })}>
                      <strong>{t.title}</strong>
                      <span className="muted">
                        訪問日 {t.visitDate}・写真 {s.photoCount} 枚・
                        {SESSION_STATUS_LABEL[s.sessionStatus]}
                      </span>
                      {s.isSample && <span className="badge">仮データ</span>}
                    </a>
                  </li>
                )
              })}
            </ul>
          )
        }}
      </Async>
    </section>
  )
}

/** 取り込み結果・写真一覧（1セッション分） */
const CHECK_LIVE_LABEL = { waiting: '待機中', running: '検査中', done: '完了', error: 'エラー', interrupted: '中断' }

export function SessionDetail({ sessionId }: { sessionId: string }) {
  const temp = useImportSession()
  const holding = temp.savedSessionId === sessionId
  const liveChecks = holding ? temp.checks : {}
  const finished = Object.values(liveChecks).filter((c) => c === 'done' || c === 'error').length
  const total = Object.keys(liveChecks).length
  // 検査が1枚終わるごとに読み直す
  const { state } = useAsync(loadAll, `${sessionId}:${finished}`)
  return (
    <section>
      <a href={href({ name: 'sessions' })} className="back">
        ← 一覧へ戻る
      </a>
      <Async state={state}>
        {(data) => {
          const s = data.sessions.find((x) => x.sessionId === sessionId)
          if (!s) return <p className="error">この取り込みは見つかりません。</p>
          const t = sessionTitle(data, s)
          const latest = latestReviewByAnalysis(data.reviews)
          const photos = data.analyses
            .filter((a) => a.sessionId === sessionId)
            .sort((a, b) => a.fileName.localeCompare(b.fileName))
          return (
            <>
              <h1>{t.title}</h1>
              <p className="muted">
                訪問日 {t.visitDate}・取り込み {formatDateTime(s.importedAt)}
              </p>
              {holding && total > 0 && (
                <p className="summary" role="status">
                  基本検査 {finished} / {total} 枚{finished < total ? '・検査中…' : '・完了'}
                </p>
              )}
              {holding && (
                <div className="notice">
                  <p>取り込みを保存しました。写真はこのセッションを終了するまでメモリ上だけで保持しています。</p>
                  <button className="button" onClick={() => importSession.release()}>
                    セッションを終了（写真を破棄）
                  </button>
                </div>
              )}
              <table className="table">
                <thead>
                  <tr>
                    {holding && <th></th>}
                    <th>ファイル名</th>
                    <th>基本検査</th>
                    <th>一致・類似</th>
                    <th>教員判定</th>
                  </tr>
                </thead>
                <tbody>
                  {photos.map((a) => {
                    const r = latest.get(a.analysisId)
                    const live = liveChecks[a.analysisId]
                    const matches = a.basicCheckResult.status === 'done' ? findMatches(a, data.analyses) : []
                    const exact = matches.filter((m) => m.kind === 'exact').length
                    const similar = matches.length - exact
                    return (
                      <tr key={a.analysisId}>
                        {holding && (
                          <td>
                            <Thumb bitmap={importSession.getPreviewByAnalysis(a.analysisId)} label={a.fileName} />
                          </td>
                        )}
                        <td>
                          <a href={href({ name: 'photo', analysisId: a.analysisId })}>
                            {a.fileName}
                          </a>
                        </td>
                        <td>
                          {live && live !== 'done' ? CHECK_LIVE_LABEL[live] : CHECK_STATUS_LABEL[a.basicCheckResult.status]}
                        </td>
                        <td>
                          {a.basicCheckResult.status !== 'done'
                            ? '—'
                            : matches.length === 0
                              ? 'なし'
                              : (
                                  <span className="warn">
                                    {exact > 0 && `同一 ${exact}`}
                                    {exact > 0 && similar > 0 && '・'}
                                    {similar > 0 && `類似 ${similar}`}
                                  </span>
                                )}
                        </td>
                        <td>{r ? REVIEW_STATUS_LABEL[r.reviewStatus] : '未確認'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <p className="muted small">
                写真本体は保存していません。写真の表示は取り込みセッション中だけ行います。
              </p>
              <BasicCheckLimits />
            </>
          )
        }}
      </Async>
    </section>
  )
}
