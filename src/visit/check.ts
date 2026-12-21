// 取り込みの写真に訪問先照合を行い、結果を保存する（先生が実行したときだけ動く）。
// 外部へ送るのは訪問先の名前と公開画像のファイル名だけ。写真・読み取った文字は送らず、文字は保存もしない。
import { errorMessage } from '../errors'
import { SIMILAR_THRESHOLD } from '../checks/compare'
import { hammingDistance } from '../checks/phash'
import { getDB, STRICT } from '../db/db'
import { nowIso } from '../db/repo'
import type { DestinationDetail } from '../db/types'
import { matchText, nameCandidates, verdictFor, VERDICT_LABEL } from './match'
import { createOcr } from './ocr'
import { openPhoto } from './photo'
import { fetchPlace, hashPublicImage, type PlaceInfo } from './wiki'

export type DestinationTarget = { analysisId: string; getFile: () => File | null }
export type Progress = (message: string) => void

/** 結果の要約（訪問の証明ではないことが分かる表現にする） */
export function summarizeDestination(d: DestinationDetail): string {
  const parts = [VERDICT_LABEL[d.verdict]]
  if (d.text === 'full') parts.push('看板などに訪問先名らしき文字あり')
  else if (d.text === 'partial') parts.push('看板などに訪問先名の一部らしき文字あり')
  if (d.reuseDistance !== null && d.reuseDistance <= SIMILAR_THRESHOLD) parts.push('公開画像とほぼ同じ（流用の可能性）')
  if (!d.articleTitle) parts.push('公開情報なし')
  return parts.join('／')
}

async function save(analysisId: string, detail: DestinationDetail | null, error?: string) {
  const db = await getDB()
  const tx = db.transaction('analyses', 'readwrite', STRICT)
  const cur = await tx.store.get(analysisId)
  if (cur)
    await tx.store.put({
      ...cur,
      destination: detail ?? cur.destination,
      destinationResult: detail ? { status: 'done', summary: summarizeDestination(detail) } : { status: 'error', summary: error ?? '照合できませんでした' },
    })
  await tx.done
}

export async function runDestinationCheck(
  destinationName: string,
  targets: DestinationTarget[],
  progress: Progress,
  isCancelled: () => boolean,
): Promise<{ place: PlaceInfo | null; placeError: string | null; ocrError: string | null; done: number }> {
  let place: PlaceInfo | null = null
  let placeError: string | null = null
  // 1. 公開情報（取得できなくても文字読み取りは続ける）
  try {
    progress('Wikipedia から公開情報を取得中…')
    place = await fetchPlace(destinationName)
    if (!place) placeError = '該当する記事が見つかりませんでした'
    else {
      const imgs = place.images
      let n = 0
      let next = 0
      const worker = async () => {
        while (next < imgs.length && !isCancelled()) {
          const img = imgs[next++]
          try {
            img.phash = await hashPublicImage(img)
          } catch (e) {
            img.error = errorMessage(e)
          }
          progress(`公開画像を確認中 ${++n}/${imgs.length}`)
        }
      }
      // Wikimedia の負荷に配慮して2枚ずつ取得する
      await Promise.all([worker(), worker()])
    }
  } catch (e) {
    placeError = `公開情報を取得できませんでした（${errorMessage(e)}）`
  }
  // 2. 写真ごとに文字読み取りと流用チェック（端末内）
  const candidates = nameCandidates(destinationName, place?.title ?? '')
  let ocr: Awaited<ReturnType<typeof createOcr>> | null = null
  let done = 0
  let ocrError: string | null = null
  try {
    progress('文字読み取りの準備中…')
    try {
      ocr = await createOcr()
    } catch (e) {
      ocr = null
      ocrError = `文字読み取りの部品を読み込めませんでした（${errorMessage(e)}）`
    }
    for (let i = 0; i < targets.length; i++) {
      if (isCancelled()) break
      const t = targets[i]
      progress(`照合中 ${i + 1}/${targets.length}`)
      const file = t.getFile()
      if (!file) {
        await save(t.analysisId, null, '写真がないため照合できませんでした。再度取り込むと照合できます')
        continue
      }
      try {
        const photo = await openPhoto(file)
        try {
          let best: { d: number; idx: number } | null = null
          for (const [idx, img] of (place?.images ?? []).entries()) {
            if (!img.phash) continue
            const d = hammingDistance(photo.phash, img.phash)
            if (!best || d < best.d) best = { d, idx }
          }
          let text: DestinationDetail['text'] = 'unread'
          if (ocr) {
            const r = await ocr.read(photo.image)
            const clear = matchText(r.clearText, candidates)
            text = (clear.kind !== 'none' ? clear : matchText(r.text, candidates)).kind
          }
          const img = best ? place?.images[best.idx] : undefined
          await save(t.analysisId, {
            verdict: verdictFor({ kind: text === 'unread' ? 'none' : text }, text !== 'unread'),
            text,
            reuseDistance: best?.d ?? null,
            articleTitle: place?.title ?? null,
            articleUrl: place?.pageUrl ?? null,
            imagePageUrl: img?.pageUrl ?? null,
            imageLicense: img?.license ?? null,
            fetchedAt: place?.fetchedAt ?? null,
            checkedAt: nowIso(),
          })
          done++
        } finally {
          photo.image.close()
        }
      } catch (e) {
        await save(t.analysisId, null, `照合に失敗しました：${errorMessage(e)}`)
      }
    }
  } finally {
    await ocr?.close()
  }
  return { place, placeError, ocrError, done }
}
