import { useEffect, useRef, useState } from 'react'
import { hammingDistance } from '../checks/phash'
import { SIMILAR_THRESHOLD } from '../checks/compare'
import { matchText, nameCandidates, verdictFor, VERDICT_LABEL, type TextMatch, type Verdict } from '../visit/match'
import { createOcr } from '../visit/ocr'
import { openPhoto } from '../visit/photo'
import { fetchPlace, hashPublicImage, type PlaceInfo } from '../visit/wiki'
import { href } from '../router'

type Row = {
  no: number
  format: string
  text: string
  dropped?: number
  textMatch?: TextMatch
  ocrMs?: number
  nearest?: { distance: number; image: number }
  verdict: Verdict
  error?: string
}

const TEXT_LABEL: Record<TextMatch['kind'], string> = {
  full: '名前あり',
  partial: '名前の一部あり',
  none: 'なし',
}

export function VisitLab() {
  const [name, setName] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [place, setPlace] = useState<PlaceInfo | null>(null)
  const [placeError, setPlaceError] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [status, setStatus] = useState('')
  const [running, setRunning] = useState(false)
  const [copied, setCopied] = useState(false)
  const cancelled = useRef(false)

  useEffect(() => {
    cancelled.current = false
    return () => {
      cancelled.current = true
    }
  }, [])

  const run = async () => {
    setRunning(true)
    setRows([])
    setPlace(null)
    setPlaceError('')
    setCopied(false)
    let info: PlaceInfo | null = null
    // 1. 公開情報（取得できなくても、文字読み取りは続ける）
    try {
      setStatus('Wikipedia から公開情報を取得中…')
      info = await fetchPlace(name)
      if (!info) setPlaceError('該当する記事が見つかりませんでした')
      else {
        // 2枚ずつ並べて取得する（Wikimedia の負荷に配慮）
        let done = 0
        const imgs = info.images
        const next = { i: 0 }
        const worker = async () => {
          while (next.i < imgs.length && !cancelled.current) {
            const img = imgs[next.i++]
            try {
              img.phash = await hashPublicImage(img)
            } catch (e) {
              img.error = e instanceof Error ? e.message : String(e)
            }
            setStatus(`公開画像を確認中 ${++done}/${imgs.length}`)
          }
        }
        await Promise.all([worker(), worker()])
        if (cancelled.current) return
        setPlace({ ...info })
      }
    } catch (e) {
      setPlaceError(`公開情報を取得できませんでした：${e instanceof Error ? e.message : String(e)}`)
    }
    // 2. 写真ごとに、文字読み取りと公開画像との比較（すべて端末内）
    const candidates = nameCandidates(name, info?.title ?? '')
    const out: Row[] = []
    let ocr: Awaited<ReturnType<typeof createOcr>> | null = null
    try {
      setStatus('文字読み取りの準備中…')
      try {
        ocr = await createOcr()
      } catch (e) {
        setPlaceError((p) => `${p ? p + '。' : ''}文字読み取りを準備できませんでした：${e instanceof Error ? e.message : String(e)}`)
      }
      for (let i = 0; i < files.length; i++) {
        if (cancelled.current) return
        setStatus(`照合中 ${i + 1}/${files.length}`)
        const row: Row = { no: i + 1, format: '', text: '', verdict: 'failed' }
        try {
          const photo = await openPhoto(files[i])
          row.format = photo.format
          try {
            const hashes = (info?.images ?? []).map((img, idx) => ({ idx, h: img.phash }))
            for (const { idx, h } of hashes) {
              if (!h) continue
              const d = hammingDistance(photo.phash, h)
              if (!row.nearest || d < row.nearest.distance) row.nearest = { distance: d, image: idx }
            }
            if (ocr) {
              const r = await ocr.read(photo.image)
              row.text = r.clearText.trim()
              row.dropped = r.dropped
              row.ocrMs = r.ms
              // 確からしい文字で探し、見つからなければ読み取った文字すべてで探す
              const clear = matchText(r.clearText, candidates)
              row.textMatch = clear.kind !== 'none' ? clear : matchText(r.text, candidates)
            }
            row.verdict = verdictFor(row.textMatch ?? { kind: 'none' }, !!ocr)
          } finally {
            photo.image.close()
          }
        } catch (e) {
          row.error = e instanceof Error ? e.message : String(e)
        }
        out.push(row)
        setRows([...out])
      }
      setStatus(`完了（${out.length} 枚）`)
    } finally {
      await ocr?.close()
      setRunning(false)
    }
  }

  const tsv = () =>
    [
      ['番号', '形式', '看板の文字', '読み取りms', '公開画像との違い', '流用の可能性', 'まとめ', 'エラー'],
      ...rows.map((r) => [
        r.no,
        r.format,
        r.textMatch ? TEXT_LABEL[r.textMatch.kind] : '',
        r.ocrMs ? Math.round(r.ocrMs) : '',
        r.nearest?.distance ?? '',
        r.nearest && r.nearest.distance <= SIMILAR_THRESHOLD ? 'あり' : '',
        VERDICT_LABEL[r.verdict],
        r.error ?? '',
      ]),
    ]
      .map((l) => l.join('\t'))
      .join('\n')

  return (
    <section>
      <a className="back" href={href({ name: 'settings' })}>
        ← 設定へ戻る
      </a>
      <h1>訪問先照合の検証（試作）</h1>
      <p className="notice">
        <strong>提出された写真ではなく、自分で用意した試験用の写真</strong>を使ってください。写真・結果は保存せず、
        この画面を離れると消えます。
      </p>
      <ul className="notes small">
        <li>外へ送るのは、入力した訪問先の名前（Wikipedia の検索語）と公開画像のファイル名だけです。写真や写真から求めた値は送りません。</li>
        <li>看板の文字読み取りと公開画像との比較は、すべて端末内で行います。初回は文字読み取りの部品（約6MB）をこのアプリの公開場所から取得します。</li>
        <li>結果は参考情報です。名前が写っていても、公開画像と違っていても、訪問したかどうかの証明にはなりません。</li>
      </ul>

      <h2>1. 訪問先と写真</h2>
      <div className="form">
        <label>
          訪問先の名前（試験用）
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={running} />
        </label>
        <label className="button">
          写真を選ぶ（{files.length}枚）
          <input
            type="file"
            multiple
            hidden
            disabled={running}
            onChange={(e) => {
              setFiles(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
        </label>
        <button
          className="button primary"
          disabled={running || !name.trim() || files.length === 0}
          onClick={() => void run()}
        >
          照合する
        </button>
      </div>
      {status && <p>{status}</p>}
      {placeError && <p className="warn">{placeError}</p>}

      {place && (
        <>
          <h2>2. 取得した公開情報</h2>
          <dl className="dl">
            <div className="dl-row">
              <dt>記事</dt>
              <dd>
                <a href={place.pageUrl} target="_blank" rel="noreferrer">
                  {place.title}
                </a>
              </dd>
            </div>
            <div className="dl-row">
              <dt>取得日時</dt>
              <dd>{new Date(place.fetchedAt).toLocaleString('ja-JP')}</dd>
            </div>
            <div className="dl-row">
              <dt>所在地（記事の座標）</dt>
              <dd>{place.coordinates ? `${place.coordinates.lat.toFixed(4)}, ${place.coordinates.lon.toFixed(4)}` : 'なし'}</dd>
            </div>
            <div className="dl-row">
              <dt>公開画像</dt>
              <dd>
                {place.images.filter((i) => i.phash).length} 枚を確認（取得失敗 {place.images.filter((i) => i.error).length} 枚）
              </dd>
            </div>
          </dl>
        </>
      )}

      {rows.length > 0 && (
        <>
          <h2>3. 写真ごとの結果</h2>
          <table className="table">
            <thead>
              <tr>
                <th>番号</th>
                <th>看板の文字</th>
                <th>公開画像</th>
                <th>まとめ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const img = r.nearest ? place?.images[r.nearest.image] : undefined
                return (
                  <tr key={r.no}>
                    <td>{r.no}</td>
                    <td>
                      {r.error
                        ? `エラー：${r.error}`
                        : r.textMatch
                          ? `${TEXT_LABEL[r.textMatch.kind]}${r.textMatch.name ? `（${r.textMatch.name}）` : ''}`
                          : '-'}
                      {r.text || r.dropped ? (
                        <details>
                          <summary className="muted small">読み取った文字</summary>
                          <span className="small" style={{ whiteSpace: 'pre-wrap' }}>
                            {r.text.slice(0, 200) || '（確からしい文字なし）'}
                          </span>
                          {r.dropped ? <span className="muted small">（模様などを見誤った可能性が高い {r.dropped} 語は省略）</span> : null}
                        </details>
                      ) : null}
                    </td>
                    <td>
                      {r.nearest ? (
                        <>
                          違い {r.nearest.distance}
                          <span className="muted small">（最も近い画像：{img?.title}）</span>
                          {r.nearest.distance <= SIMILAR_THRESHOLD && (
                            <>
                              {' '}
                              <strong>流用の可能性</strong>（
                              <a href={img?.pageUrl} target="_blank" rel="noreferrer">
                                出典
                              </a>
                              、{img?.license}）
                            </>
                          )}
                        </>
                      ) : (
                        '比較なし'
                      )}
                    </td>
                    <td>{VERDICT_LABEL[r.verdict]}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="muted small">
            「違い」は 0 に近いほど公開画像と似ています（{SIMILAR_THRESHOLD} 以下で流用の可能性）。読み取り時間：
            {rows
              .filter((r) => r.ocrMs)
              .map((r) => `${(r.ocrMs! / 1000).toFixed(1)}秒`)
              .join('、')}
          </p>
          <button
            className="button"
            onClick={() => void navigator.clipboard.writeText(tsv()).then(() => setCopied(true))}
          >
            結果をコピー（ファイル名・読み取った文字は含みません）
          </button>
          {copied && <span className="muted small"> コピーしました</span>}
        </>
      )}
    </section>
  )
}
