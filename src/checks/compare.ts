import type { PhotoAnalysis } from '../db/types'
import { hammingDistance } from './phash'

/**
 * 類似候補とみなす pHash の違いの上限（0〜64）。
 * 試験画像で実測して決めた値（README / PROGRESS を参照）。断定ではなく確認候補の目安。
 */
export const SIMILAR_THRESHOLD = 10

export type MatchCandidate = {
  analysis: PhotoAnalysis
  kind: 'exact' | 'similar'
  /** pHash の違い（exact のときは 0 とは限らない） */
  distance: number | null
}

/** 端末内に保存された他の解析結果から、同一・類似の候補を探す */
export function findMatches(target: PhotoAnalysis, all: PhotoAnalysis[], threshold = SIMILAR_THRESHOLD): MatchCandidate[] {
  const out: MatchCandidate[] = []
  for (const a of all) {
    if (a.analysisId === target.analysisId || a.isSample) continue
    const distance =
      target.perceptualHash && a.perceptualHash ? hammingDistance(target.perceptualHash, a.perceptualHash) : null
    if (target.sha256 && a.sha256 === target.sha256) out.push({ analysis: a, kind: 'exact', distance })
    else if (distance !== null && distance <= threshold) out.push({ analysis: a, kind: 'similar', distance })
  }
  return out.sort((x, y) => (x.kind === y.kind ? (x.distance ?? 0) - (y.distance ?? 0) : x.kind === 'exact' ? -1 : 1))
}

/** 参考表示用：しきい値に関係なく、pHash が最も近い記録 */
export function nearest(target: PhotoAnalysis, all: PhotoAnalysis[]): { analysis: PhotoAnalysis; distance: number } | null {
  if (!target.perceptualHash) return null
  let best: { analysis: PhotoAnalysis; distance: number } | null = null
  for (const a of all) {
    if (a.analysisId === target.analysisId || a.isSample || !a.perceptualHash) continue
    const d = hammingDistance(target.perceptualHash, a.perceptualHash)
    if (!best || d < best.distance) best = { analysis: a, distance: d }
  }
  return best
}
