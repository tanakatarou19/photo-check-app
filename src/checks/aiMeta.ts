// 写真に書き込まれた「AI生成・AI編集の記録」を探す（端末内、外部送信なし）。
// - IPTC DigitalSourceType（XMP や C2PA の中に書かれる）
// - C2PA（コンテンツの来歴情報。JPEG は APP11 の JUMBF、HEIC/PNG/WebP も JUMBF ボックス）
// 記録は削除・改変でき、SNS 送信等で消えることも多い。「記録なし」は AI 不使用の証明にならない。

export type AiMetaResult = {
  /** 'generated'：AI で生成 / 'composite'：AI で一部を編集・合成 / 'none'：記録なし */
  digitalSource: 'generated' | 'composite' | 'none'
  /** C2PA の来歴情報があるか */
  c2pa: boolean
  /** 見つかった手がかり（表示用） */
  hints: string[]
}

const enc = new TextEncoder()
const PATTERNS = {
  generated: [enc.encode('trainedAlgorithmicMedia'), enc.encode('algorithmicMedia')],
  composite: [enc.encode('compositeWithTrainedAlgorithmicMedia'), enc.encode('compositeSynthetic')],
  c2pa: [enc.encode('c2pa')],
  jumd: enc.encode('jumd'),
}

function indexOf(hay: Uint8Array, needle: Uint8Array, from = 0): number {
  const n = needle.length
  const first = needle[0]
  outer: for (let i = hay.indexOf(first, from); i !== -1 && i <= hay.length - n; i = hay.indexOf(first, i + 1)) {
    for (let j = 1; j < n; j++) if (hay[i + j] !== needle[j]) continue outer
    return i
  }
  return -1
}

/** JUMBF の説明ボックス（jumd）の直後にラベル c2pa があるか */
function hasC2pa(b: Uint8Array): boolean {
  for (let i = indexOf(b, PATTERNS.jumd); i !== -1; i = indexOf(b, PATTERNS.jumd, i + 4)) {
    const window = b.subarray(i, Math.min(b.length, i + 48))
    if (indexOf(window, PATTERNS.c2pa[0]) !== -1) return true
  }
  return false
}

export function findAiMetadata(buffer: ArrayBuffer): AiMetaResult {
  const b = new Uint8Array(buffer)
  const hints: string[] = []
  let digitalSource: AiMetaResult['digitalSource'] = 'none'
  if (PATTERNS.composite.some((p) => indexOf(b, p) !== -1)) {
    digitalSource = 'composite'
    hints.push('AIによる編集・合成の記録（IPTC DigitalSourceType）')
  } else if (PATTERNS.generated.some((p) => indexOf(b, p) !== -1)) {
    digitalSource = 'generated'
    hints.push('AIによる生成の記録（IPTC DigitalSourceType）')
  }
  const c2pa = hasC2pa(b)
  if (c2pa) hints.push('来歴情報（C2PA）あり')
  return { digitalSource, c2pa, hints }
}
