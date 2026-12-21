import { errorMessage } from '../errors'
import { useRef, useState } from 'react'
import { runDestinationCheck } from '../visit/check'
import { Async } from '../components/Async'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ReviewForm } from '../components/ReviewForm'
import { Thumb } from '../components/Thumb'
import { importSession } from '../import/session'
import { useImportSession } from '../import/useImportSession'
import { deletedSummary, formatDateTime } from '../format'
import { deleteSessions, loadAll, putReviews, type AllData } from '../db/repo'
import { latestReviewByAnalysis } from '../db/stats'
import { findMatches, SIMILAR_THRESHOLD } from '../checks/compare'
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
  const { state, reload } = useAsync(loadAll)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirm, setConfirm] = useState(false)
  const [message, setMessage] = useState('')
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  return (
    <section>
      <h1>提出・解析一覧</h1>
      {message && (
        <p className="summary" role="status">
          {message}
        </p>
      )}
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
          const photoCount = data.analyses.filter((a) => selected.has(a.sessionId)).length
          return (
            <>
            <div className="row">
              {selecting ? (
                <>
                  <button
                    className="button"
                    onClick={() =>
                      setSelected(selected.size === sessions.length ? new Set() : new Set(sessions.map((s) => s.sessionId)))
                    }
                  >
                    {selected.size === sessions.length ? 'すべて外す' : 'すべて選ぶ'}
                  </button>
                  <button className="button danger" disabled={selected.size === 0} onClick={() => setConfirm(true)}>
                    選んだ {selected.size} 件を削除
                  </button>
                  <button
                    className="button"
                    onClick={() => {
                      setSelecting(false)
                      setSelected(new Set())
                    }}
                  >
                    やめる
                  </button>
                </>
              ) : (
                <button className="button" onClick={() => setSelecting(true)}>
                  選んで削除
                </button>
              )}
            </div>
            <ConfirmDialog
              open={confirm}
              title="選んだ取り込みを削除しますか？"
              message={`取り込み ${selected.size} 件と、その写真 ${photoCount} 枚の解析結果（ハッシュ値などを含む）・判定を、この端末から削除します。元に戻せません。`}
              confirmLabel="削除する"
              danger
              onCancel={() => setConfirm(false)}
              onConfirm={() => {
                setConfirm(false)
                const ids = [...selected]
                if (ids.includes(importSession.getSnapshot().savedSessionId ?? '')) importSession.release()
                void deleteSessions(ids).then(
                  (r) => {
                    setMessage(deletedSummary(r))
                    setSelected(new Set())
                    setSelecting(false)
                    reload()
                  },
                  (e: unknown) => setMessage(`削除できませんでした：${errorMessage(e)}`),
                )
              }}
            />
            <ul className="list">
              {sessions.map((s) => {
                const t = sessionTitle(data, s)
                return (
                  <li key={s.sessionId} className={selecting ? 'selectable' : undefined}>
                    {selecting && (
                      <input
                        type="checkbox"
                        aria-label={`${t.title} を選ぶ`}
                        checked={selected.has(s.sessionId)}
                        onChange={() => toggle(s.sessionId)}
                      />
                    )}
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
            </>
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
  const { state, reload } = useAsync(loadAll, `${sessionId}:${finished}`)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [destStatus, setDestStatus] = useState('')
  const [destRunning, setDestRunning] = useState(false)
  const runGen = useRef(0)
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
                    <th className="select-cell">
                      <input
                        type="checkbox"
                        aria-label="すべての写真を選ぶ"
                        checked={photos.length > 0 && selected.size === photos.length}
                        onChange={() =>
                          setSelected(selected.size === photos.length ? new Set() : new Set(photos.map((p) => p.analysisId)))
                        }
                      />
                    </th>
                    {holding && <th></th>}
                    <th>ファイル名</th>
                    <th>基本検査</th>
                    <th>一致・類似</th>
                    <th>詳細</th>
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
                        <td className="select-cell">
                          <input
                            type="checkbox"
                            aria-label={`${a.fileName} を選ぶ`}
                            checked={selected.has(a.analysisId)}
                            onChange={() =>
                              setSelected((cur) => {
                                const n = new Set(cur)
                                if (n.has(a.analysisId)) n.delete(a.analysisId)
                                else n.add(a.analysisId)
                                return n
                              })
                            }
                          />
                        </td>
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
                        <td className="small">
                          {a.aiMeta && a.aiMeta.digitalSource !== 'none' && <div className="warn">AI記録あり</div>}
                          {a.destination?.reuseDistance != null && a.destination.reuseDistance <= SIMILAR_THRESHOLD && (
                            <div className="warn">流用の可能性</div>
                          )}
                          {a.destination && a.destination.text !== 'none' && a.destination.text !== 'unread' && <div>施設名の文字</div>}
                          {a.destinationResult.status === 'error' && <div className="muted">照合エラー</div>}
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

              <h2>選んだ写真にまとめて判定</h2>
              <p className="muted small">
                {selected.size === 0
                  ? '表の左の欄で写真を選んでください（いちばん上の欄ですべて選べます）。'
                  : `${selected.size} 枚を選んでいます。写真ごとに同じ判定を記録します。あとから1枚ずつ変更できます。`}
              </p>
              <ReviewForm
                submitLabel={`選んだ ${selected.size} 枚に登録する`}
                disabled={selected.size === 0}
                onSubmit={async (reviewStatus, comment) => {
                  await putReviews({
                    targets: [...selected].map((analysisId) => ({ analysisId, sessionId })),
                    reviewStatus,
                    comment,
                  })
                  setSelected(new Set())
                  reload()
                }}
              />

              <h2>訪問先照合</h2>
              {holding ? (
                <>
                  <p className="muted small">
                    訪問先名「{data.visits.find((v) => v.visitId === s.visitId)?.destinationName}」で Wikipedia の公開情報を取得し、
                    この取り込みの写真すべてについて、看板などの文字と公開画像との流用を端末内で調べます。外部へ送るのは訪問先名だけで、写真は送りません。
                    初回は文字読み取りの部品（約6MB）を取得します。
                  </p>
                  <button
                    className="button primary"
                    disabled={destRunning || finished < total}
                    onClick={() => {
                      const gen = ++runGen.current
                      const name = data.visits.find((v) => v.visitId === s.visitId)?.destinationName ?? ''
                      setDestRunning(true)
                      void runDestinationCheck(
                        name,
                        photos.map((p) => ({ analysisId: p.analysisId, getFile: () => importSession.getFileByAnalysis(p.analysisId) })),
                        setDestStatus,
                        () => gen !== runGen.current || importSession.getSnapshot().savedSessionId !== sessionId,
                      )
                        .then(
                          (r) =>
                            setDestStatus(
                              `照合が終わりました（${r.done} 枚）。${r.placeError ?? `使った記事：${r.place?.title}`}${r.ocrError ? `。${r.ocrError}` : ''}`,
                            ),
                          (e: unknown) => setDestStatus(`照合できませんでした：${errorMessage(e)}`),
                        )
                        .finally(() => {
                          setDestRunning(false)
                          reload()
                        })
                    }}
                  >
                    {destRunning ? '照合中…' : '訪問先照合を実行'}
                  </button>
                  {finished < total && <p className="muted small">基本検査が終わると実行できます。</p>}
                  {destStatus && (
                    <p className="small" role="status">
                      {destStatus}
                    </p>
                  )}
                </>
              ) : (
                <p className="muted small">写真を取り込んでいる間（セッション中）だけ実行できます。照合するには、もう一度写真を取り込んでください。</p>
              )}
              <p className="muted small">照合結果は参考情報です。施設名が写っていても、公開画像と違っていても、訪問の証明にはなりません。</p>

              <BasicCheckLimits />

              <h2>この取り込みの削除</h2>
              <p className="muted small">確認が終わったら、写真の解析結果（ハッシュ値などを含む）と判定をこの端末から削除できます。</p>
              <button className="button danger" onClick={() => setConfirmDelete(true)}>
                この取り込みを削除
              </button>
              {deleteError && <p className="error">{deleteError}</p>}
              <ConfirmDialog
                open={confirmDelete}
                title="この取り込みを削除しますか？"
                message={`${t.title}（${t.visitDate}）の写真 ${photos.length} 枚の解析結果・判定を削除します。元に戻せません。`}
                confirmLabel="削除する"
                danger
                onCancel={() => setConfirmDelete(false)}
                onConfirm={() => {
                  setConfirmDelete(false)
                  if (holding) importSession.release()
                  void deleteSessions([sessionId]).then(
                    () => {
                      location.hash = href({ name: 'sessions' })
                    },
                    (e: unknown) => setDeleteError(`削除できませんでした：${errorMessage(e)}`),
                  )
                }}
              />
            </>
          )
        }}
      </Async>
    </section>
  )
}
