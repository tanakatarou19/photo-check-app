import { Async } from '../components/Async'
import { formatDateTime } from '../format'
import { loadAll } from '../db/repo'
import { summarize } from '../db/stats'
import { href } from '../router'
import { useAsync } from '../useAsync'

export function Home() {
  const { state } = useAsync(async () => summarize(await loadAll()))
  return (
    <section>
      <h1>ホーム</h1>
      <Async state={state}>
        {(s) => (
          <>
            <div className="tiles">
              <Tile label="取り込みセッション" value={s.sessionCount} />
              <Tile label="写真（解析結果）" value={s.photoCount} />
              <Tile label="未確認" value={s.byReview.unreviewed} />
              <Tile label="要再確認" value={s.byReview.recheck} />
              <Tile label="確認済み" value={s.byReview.confirmed} />
              <Tile label="不備あり" value={s.byReview.deficient} />
            </div>
            <p className="muted">最終取り込み：{formatDateTime(s.lastImportedAt)}</p>
          </>
        )}
      </Async>
      <a className="button primary block" href={href({ name: 'import' })}>
        新しい取り込み
      </a>
      <p className="home-guide">
        <a href={href({ name: 'guide' })}>使い方・注意事項を見る</a>
      </p>
    </section>
  )
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="tile">
      <span className="tile-value">{value}</span>
      <span className="tile-label">{label}</span>
    </div>
  )
}
