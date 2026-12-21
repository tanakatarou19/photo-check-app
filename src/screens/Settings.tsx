import { errorMessage } from '../errors'
import { useState } from 'react'
import { href } from '../router'
import { Async } from '../components/Async'
import { ConfirmDialog } from '../components/ConfirmDialog'
import {
  countAll,
  deleteAllData,
  deleteSampleData,
  updateSampleReviews,
} from '../db/repo'
import { createSampleData } from '../db/sampleData'
import { auditStorage, type AuditItem } from '../audit'
import { useAsync } from '../useAsync'

const STORE_LABEL = {
  groups: 'グループ',
  visits: '訪問先',
  sessions: '取り込みセッション',
  analyses: '写真の解析結果',
  reviews: '教員判定',
} as const

async function loadStorageInfo() {
  const counts = await countAll()
  const persisted = (await navigator.storage?.persisted?.()) ?? false
  return { counts, persisted }
}

export function Settings() {
  const { state, reload } = useAsync(loadStorageInfo)
  const [message, setMessage] = useState<string | null>(null)
  const [confirmAll, setConfirmAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [audit, setAudit] = useState<AuditItem[] | null>(null)

  const run = async (fn: () => Promise<string>) => {
    setBusy(true)
    try {
      setMessage(await fn())
    } catch (e) {
      setMessage(`失敗しました：${errorMessage(e)}`)
    } finally {
      setBusy(false)
      reload()
    }
  }

  const total =
    state.status === 'ready'
      ? Object.values(state.data.counts).reduce((a, b) => a + b, 0)
      : 0

  return (
    <section>
      <h1>設定・データ管理</h1>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}

      <a className="button block" href={href({ name: 'guide' })}>
        使い方・注意事項
      </a>

      <h2>保存データ</h2>
      <Async state={state}>
        {({ counts, persisted }) => (
          <>
            <dl className="dl">
              {Object.entries(STORE_LABEL).map(([k, label]) => (
                <div key={k} className="dl-row">
                  <dt>{label}</dt>
                  <dd>{counts[k as keyof typeof counts]} 件</dd>
                </div>
              ))}
              <div className="dl-row">
                <dt>消えにくい保存</dt>
                <dd>{persisted ? '許可済み' : '未許可'}</dd>
              </div>
            </dl>
            {!persisted && navigator.storage?.persist && (
              <button
                className="button"
                disabled={busy}
                onClick={() =>
                  run(async () =>
                    (await navigator.storage.persist())
                      ? '消えにくい保存が許可されました。'
                      : 'ブラウザが許可しませんでした。ホーム画面に追加すると許可されやすくなります。',
                  )
                }
              >
                消えにくい保存をブラウザに求める
              </button>
            )}
          </>
        )}
      </Async>

      <h2>保存領域の確認</h2>
      <p className="muted small">
        アプリが使える保存場所に、写真の本体やプレビューが残っていないかを調べます。
      </p>
      <button
        className="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            setAudit(await auditStorage())
          } finally {
            setBusy(false)
          }
        }}
      >
        保存領域を確認する
      </button>
      {audit && (
        <ul className="audit" role="status">
          {audit.map((a) => (
            <li key={a.area}>
              <span className={a.ok ? 'ok' : 'ng'}>{a.ok ? '○' : '×'}</span>
              <span>
                {a.area}
                <small>{a.detail}</small>
              </span>
            </li>
          ))}
        </ul>
      )}

      <h2>動作確認用の仮データ</h2>
      <p className="muted small">
        架空のグループ・訪問先の仮データで、保存・表示・更新・削除を確認できます。写真は含みません。
      </p>
      <div className="stack">
        <button
          className="button"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await createSampleData()
              return '仮データを作成しました。'
            })
          }
        >
          仮データを作る
        </button>
        <button
          className="button"
          disabled={busy}
          onClick={() =>
            run(async () => `${await updateSampleReviews()} 件の「要再確認」を「確認済み」に更新しました。`)
          }
        >
          仮データを更新する
        </button>
        <button
          className="button"
          disabled={busy}
          onClick={() => run(async () => `仮データを ${await deleteSampleData()} 件削除しました。`)}
        >
          仮データを削除する
        </button>
      </div>

      <h2>全データの削除</h2>
      <p className="muted small">
        この端末に保存したすべての解析結果・判定・グループ情報を削除します。元に戻せません。
      </p>
      <button
        className="button danger"
        disabled={busy || total === 0}
        onClick={() => setConfirmAll(true)}
      >
        すべて削除する
      </button>
      <ConfirmDialog
        open={confirmAll}
        title="すべて削除しますか？"
        message={`保存データ ${total} 件をすべて削除します。この操作は元に戻せません。`}
        confirmLabel="削除する"
        danger
        onCancel={() => setConfirmAll(false)}
        onConfirm={() => {
          setConfirmAll(false)
          run(async () => {
            await deleteAllData()
            return 'すべてのデータを削除しました。'
          })
        }}
      />

      <h2>AIモデル</h2>
      <p>未搭載（試験した判定モデルは精度が不足したため使っていません。AIの判定は行わず、写真に書き込まれたAIの記録だけを読み取ります）</p>

      <h2>詳細検査</h2>
      <ul className="notes small">
        <li>AI編集・生成の記録：基本検査と同時に、写真に書き込まれた記録（IPTC・C2PA）を端末内で読み取ります。通信はしません。</li>
        <li>訪問先照合：取り込み画面の「訪問先照合を実行」を押したときだけ、訪問先名を Wikipedia へ送り、公開情報を取得します。写真は送りません。看板などの文字読み取りと公開画像との比較は端末内で行い、読み取った文字は保存しません。</li>
      </ul>

      <h2>保存と削除について</h2>
      <ul className="notes">
        <li>写真本体・サムネイルは保存しません。保存するのは解析結果（ファイル名・大きさ・撮影日時・ハッシュ値など）と、グループ番号・訪問先・訪問日、先生の判定とコメントです。</li>
        <li>確認が終わった取り込みは、「一覧」の「選んで削除」か、取り込みの画面の「この取り込みを削除」で消してください。解析結果・判定もあわせて消え、使われなくなったグループ・訪問先も消えます。</li>
        <li>年度末など不要になったときは、この画面の「全データの削除」ですべて消せます。</li>
        <li>データはこの端末のブラウザ内だけに保存し、外部へのバックアップや同期は行いません。</li>
        <li>ブラウザのデータ消去やアプリの削除をすると、保存データも消えます。</li>
        <li>端末にダウンロードした元の写真は、このアプリからは削除できません。ファイル管理アプリなどで別途削除してください。</li>
        <li>取り込んだ写真は、取り込みセッションの終了・キャンセル・画面移動のときにアプリから解放します。ただし、ブラウザや OS のメモリ・一時領域から完全に消去されたことまでは保証できません。</li>
        <li>検査の途中でアプリが終了した写真は「中断」と記録されます。写真は保存していないため、検査するには再度取り込んでください。</li>
      </ul>

      <h2>環境</h2>
      <dl className="dl">
        <div className="dl-row">
          <dt>安全な接続（HTTPS）</dt>
          <dd>{window.isSecureContext ? 'はい' : 'いいえ'}</dd>
        </div>
        <div className="dl-row">
          <dt>起動方法</dt>
          <dd>
            {window.matchMedia('(display-mode: standalone)').matches
              ? 'ホーム画面から起動'
              : 'ブラウザで表示'}
          </dd>
        </div>
        <div className="dl-row">
          <dt>アプリのバージョン</dt>
          <dd>{__APP_VERSION__}</dd>
        </div>
      </dl>

      <h2>使用しているライブラリ</h2>
      <ul className="notes small">
        <li>React（MIT）、idb（ISC）、Workbox（MIT）</li>
        <li>
          libheif-js（LGPL-3.0）：HEIC/HEIF 写真の変換に使用（端末内で処理）。
          <a href={`${import.meta.env.BASE_URL}licenses/libheif-js-LGPL-3.0.txt`}>ライセンス全文</a>・
          <a href="https://github.com/catdad-experiments/libheif-js">ソースコード</a>
        </li>
        <li>
          tesseract.js・tesseract.js-core（Apache-2.0）、日本語文字データ tessdata_best（Apache-2.0）：看板の文字読み取りに使用（端末内で処理）。
          <a href={`${import.meta.env.BASE_URL}ocr/LICENSE-tesseract.js.txt`}>ライセンス</a>
        </li>
        <li>公開画像・記事情報：Wikipedia／ウィキメディア・コモンズ（各画像のライセンスは出典ページを参照）</li>

      </ul>
    </section>
  )
}
