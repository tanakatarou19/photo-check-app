import { useState } from 'react'
import { Async } from '../components/Async'
import { loadAll } from '../db/repo'
import { groupPhotos } from '../db/stats'
import { CHECK_STATUS_LABEL, REVIEW_STATUS_LABEL, type CheckStatus } from '../db/types'
import { formatDateTime } from '../format'
import { href } from '../router'
import { FileName } from '../components/FileName'
import { useAsync } from '../useAsync'

type Axis = 'group' | 'visit' | 'date' | 'check' | 'log'
const AXES: { key: Axis; label: string }[] = [
  { key: 'group', label: 'グループ別' },
  { key: 'visit', label: '訪問先別' },
  { key: 'date', label: '訪問日別' },
  { key: 'check', label: '検査状態別' },
  { key: 'log', label: '判定の履歴' },
]

const LOG_LIMIT = 200

export function History() {
  const [axis, setAxis] = useState<Axis>('group')
  const { state } = useAsync(loadAll)
  return (
    <section>
      <h1>履歴・集計</h1>
      <div className="tabs" role="tablist">
        {AXES.map((a) => (
          <button
            key={a.key}
            role="tab"
            aria-selected={axis === a.key}
            className={axis === a.key ? 'tab active' : 'tab'}
            onClick={() => setAxis(a.key)}
          >
            {a.label}
          </button>
        ))}
      </div>
      <Async state={state}>
        {(data) => {
          if (data.analyses.length === 0)
            return <p className="muted">まだデータがありません。</p>
          if (axis === 'log') {
            const analyses = new Map(data.analyses.map((a) => [a.analysisId, a]))
            const sessions = new Map(data.sessions.map((x) => [x.sessionId, x]))
            const groups = new Map(data.groups.map((g) => [g.groupId, g]))
            const visits = new Map(data.visits.map((v) => [v.visitId, v]))
            const log = [...data.reviews].sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt)).slice(0, LOG_LIMIT)
            if (log.length === 0) return <p className="muted">まだ判定がありません。</p>
            return (
              <>
                <p className="muted small">新しい順に最大 {LOG_LIMIT} 件。判定を変えたときも前の判定が残ります。</p>
                <table className="table">
                  <thead>
                    <tr>
                      <th>日時</th>
                      <th>写真</th>
                      <th>判定</th>
                      <th>コメント</th>
                    </tr>
                  </thead>
                  <tbody>
                    {log.map((r) => {
                      const a = r.analysisId ? analyses.get(r.analysisId) : undefined
                      const sess = sessions.get(r.sessionId)
                      const g = sess && groups.get(sess.groupId)
                      const v = sess && visits.get(sess.visitId)
                      return (
                        <tr key={r.reviewId}>
                          <td>{formatDateTime(r.reviewedAt)}</td>
                          <td>
                            {a ? <a href={href({ name: 'photo', analysisId: a.analysisId })}><FileName name={a.fileName} max={20} /></a> : '—'}
                            <div className="muted small">
                              グループ {g?.groupNumber ?? '?'}・{v?.destinationName ?? '?'}
                            </div>
                          </td>
                          <td>{REVIEW_STATUS_LABEL[r.reviewStatus]}</td>
                          <td>{r.comment}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </>
            )
          }
          if (axis === 'check') {
            const counts = new Map<CheckStatus, number>()
            for (const a of data.analyses)
              counts.set(a.basicCheckResult.status, (counts.get(a.basicCheckResult.status) ?? 0) + 1)
            return (
              <table className="table">
                <thead>
                  <tr>
                    <th>基本検査</th>
                    <th>写真</th>
                  </tr>
                </thead>
                <tbody>
                  {[...counts].map(([k, n]) => (
                    <tr key={k}>
                      <td>{CHECK_STATUS_LABEL[k]}</td>
                      <td>{n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          }
          const rows = groupPhotos(data, axis)
          return (
            <table className="table">
              <thead>
                <tr>
                  <th></th>
                  <th>写真</th>
                  <th>未確認</th>
                  <th>要再確認</th>
                  <th>確認済み</th>
                  <th>不備</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td>{r.label}</td>
                    <td>{r.photos}</td>
                    <td>{r.unreviewed}</td>
                    <td>{r.recheck}</td>
                    <td>{r.confirmed}</td>
                    <td>{r.deficient}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }}
      </Async>
    </section>
  )
}
