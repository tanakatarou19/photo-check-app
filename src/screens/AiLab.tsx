import { useEffect, useRef, useState } from 'react'
import { findAiMetadata } from '../checks/aiMeta'
import { detectFormat, FORMAT_LABEL, SUPPORTED_FORMATS } from '../import/detect'
import { CATEGORY_LABEL, flagged, metaFlagged, summarize, toTsv, type Category, type LabRow } from '../ai/lab'
import { loadModel, webgpuAvailable, type Backend, type LoadedModel } from '../ai/loader'
import { MODELS, type ModelId } from '../ai/models'
import { openImage, prepareInput } from '../ai/preprocess'
import { href } from '../router'

const IDS = Object.keys(MODELS) as ModelId[]
type Picked = { file: File; category: Category }

const pct = (c: { total: number; flagged: number }) => (c.total ? `${c.flagged}/${c.total}` : '-')

export function AiLab() {
  const [picked, setPicked] = useState<Picked[]>([])
  const [rows, setRows] = useState<LabRow[]>([])
  const [backend, setBackend] = useState<Backend>(webgpuAvailable() ? 'webgpu' : 'wasm')
  const [status, setStatus] = useState('')
  const [loadInfo, setLoadInfo] = useState<string[]>([])
  const [running, setRunning] = useState(false)
  const [copied, setCopied] = useState(false)
  const models = useRef<Map<string, LoadedModel>>(new Map())
  const cancelled = useRef(false)

  // 画面を離れたら、選んだ画像・結果・モデルをすべて手放す
  useEffect(() => {
    cancelled.current = false
    const held = models.current
    return () => {
      cancelled.current = true
      for (const m of held.values()) void m.release()
      held.clear()
    }
  }, [])

  const add = (category: Category) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    setPicked((p) => [...p, ...files.map((file) => ({ file, category }))])
  }

  const getModel = async (id: ModelId): Promise<LoadedModel> => {
    const key = `${id}:${backend}`
    const have = models.current.get(key)
    if (have) return have
    setStatus(`${MODELS[id].label} を読み込み中…`)
    const m = await loadModel(id, backend)
    models.current.set(key, m)
    setLoadInfo((l) => [...l, `${id}（${backend}）読み込み ${(m.loadMs / 1000).toFixed(1)} 秒`])
    return m
  }

  const run = async () => {
    setRunning(true)
    setRows([])
    setCopied(false)
    const out: LabRow[] = []
    try {
      const loaded: LoadedModel[] = []
      for (const id of IDS) {
        try {
          loaded.push(await getModel(id))
        } catch (e) {
          setLoadInfo((l) => [...l, `${id}（${backend}）読み込み失敗：${e instanceof Error ? e.message : String(e)}`])
        }
      }
      for (let i = 0; i < picked.length; i++) {
        if (cancelled.current) return
        const { file, category } = picked[i]
        setStatus(`判定中 ${i + 1}/${picked.length}`)
        const row: LabRow = { no: i + 1, category, format: '', width: 0, height: 0, meta: null, scores: {} }
        try {
          let buf: ArrayBuffer | null = await file.arrayBuffer()
          const format = detectFormat(new Uint8Array(buf, 0, Math.min(64, buf.byteLength)))
          row.format = FORMAT_LABEL[format]
          if (!SUPPORTED_FORMATS.includes(format)) throw new Error('対応していない形式です')
          row.meta = findAiMetadata(buf)
          buf = null
          const image = await openImage(file, format)
          try {
            row.width = image.width
            row.height = image.height
            for (const m of loaded) {
              const input = await prepareInput(image, MODELS[m.id])
              row.scores[m.id] = await m.run(input)
            }
          } finally {
            image.close()
          }
        } catch (e) {
          row.error = e instanceof Error ? e.message : String(e)
        }
        out.push(row)
        setRows([...out])
      }
      setStatus(`完了（${out.length} 枚）`)
    } finally {
      setRunning(false)
    }
  }

  const clear = () => {
    setPicked([])
    setRows([])
    setStatus('')
    setCopied(false)
  }

  const summary = summarize(rows, IDS)
  const counts = (c: Category) => picked.filter((p) => p.category === c).length

  return (
    <section>
      <a className="back" href={href({ name: 'settings' })}>
        ← 設定へ戻る
      </a>
      <h1>AI判定の検証（試験用）</h1>
      <p className="notice">
        判定モデルが使えるかを試す画面です。<strong>提出された写真ではなく、自分で用意した試験用の画像</strong>
        を使ってください。画像・結果は保存せず、端末の外へ送りません。この画面を離れると消えます。
      </p>
      <p className="muted small">
        判定は「可能性」を示すだけで、AIを使ったかどうかを断定できません。最初の実行時にモデル（約56MB）を
        このアプリの公開場所から取得します。
      </p>

      <h2>1. 画像を選ぶ</h2>
      <div className="stack">
        {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
          <label key={c} className="button">
            {CATEGORY_LABEL[c]}の画像を追加（{counts(c)}枚）
            <input type="file" multiple hidden onChange={add(c)} disabled={running} />
          </label>
        ))}
      </div>

      <h2>2. 実行</h2>
      <div className="row">
        <label>
          <input
            type="radio"
            checked={backend === 'webgpu'}
            disabled={!webgpuAvailable() || running}
            onChange={() => setBackend('webgpu')}
          />
          WebGPU{webgpuAvailable() ? '' : '（この端末では使えません）'}
        </label>
        <label>
          <input type="radio" checked={backend === 'wasm'} disabled={running} onChange={() => setBackend('wasm')} />
          WASM（CPU）
        </label>
      </div>
      <div className="row">
        <button className="button primary" disabled={running || picked.length === 0} onClick={() => void run()}>
          判定する（{picked.length}枚）
        </button>
        <button className="button" disabled={running} onClick={clear}>
          選んだ画像を消す
        </button>
      </div>
      {status && <p>{status}</p>}
      {loadInfo.length > 0 && (
        <ul className="notes small">
          {loadInfo.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}

      {rows.length > 0 && (
        <>
          <h2>3. 集計（「AIの可能性あり」とした枚数）</h2>
          <table className="table">
            <thead>
              <tr>
                <th>区分</th>
                <th>AI記録</th>
                {IDS.map((id) => (
                  <th key={id}>{id}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
                <tr key={c}>
                  <td>{CATEGORY_LABEL[c]}</td>
                  <td>{pct(summary[c].meta)}</td>
                  {IDS.map((id) => (
                    <td key={id}>{pct(summary[c][id])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">
            実写は少ないほど、AI編集・AI生成は多いほど良い結果です。しきい値：
            {IDS.map((id) => `${id} ${MODELS[id].threshold}`).join('、')}
          </p>

          <h2>4. 1枚ごとの結果</h2>
          <table className="table">
            <thead>
              <tr>
                <th>番号</th>
                <th>区分</th>
                <th>AI記録</th>
                {IDS.map((id) => (
                  <th key={id}>{id}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.no}>
                  <td>{r.no}</td>
                  <td>{CATEGORY_LABEL[r.category]}</td>
                  <td>
                    {r.error
                      ? `エラー：${r.error}`
                      : metaFlagged(r)
                        ? `あり（${r.meta?.hints.join('・')}）`
                        : 'なし'}
                  </td>
                  {IDS.map((id) => {
                    const s = r.scores[id]
                    return (
                      <td key={id}>
                        {s ? `${(s.probability * 100).toFixed(0)}%${flagged(r, id) ? ' ●' : ''} ${Math.round(s.ms)}ms` : '-'}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">● はしきい値以上（AIの可能性あり）。</p>
          <button
            className="button"
            onClick={() => {
              void navigator.clipboard.writeText(toTsv(rows, IDS)).then(() => setCopied(true))
            }}
          >
            結果をコピー（ファイル名は含みません）
          </button>
          {copied && <span className="muted small"> コピーしました</span>}
        </>
      )}
    </section>
  )
}
