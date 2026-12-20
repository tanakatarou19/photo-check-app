// 訪問先照合の判定（端末内で行う。結果は参考情報で、訪問の証明にはならない）

/** 比べやすい形にそろえる（全角半角・大文字小文字・空白や記号の違いをなくす） */
export function normalizeText(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '')
}

/** 訪問先名と記事名から、看板に書かれていそうな名前の候補を作る */
export function nameCandidates(...names: string[]): string[] {
  const out = new Set<string>()
  for (const n of names) {
    if (!n) continue
    const base = n.replace(/[（(].*?[）)]/g, '')
    for (const part of [n, base, ...base.split(/[・\s/／]/)]) {
      const t = normalizeText(part)
      if (t.length >= 2) out.add(t)
    }
  }
  return [...out].sort((a, b) => b.length - a.length)
}

/** 2つの文字列で共通する最長の連続部分の長さ */
export function longestCommon(a: string, b: string): number {
  let best = 0
  const prev = new Array<number>(b.length + 1).fill(0)
  for (let i = 1; i <= a.length; i++) {
    let diag = 0
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = a[i - 1] === b[j - 1] ? diag + 1 : 0
      if (prev[j] > best) best = prev[j]
      diag = tmp
    }
  }
  return best
}

/**
 * 検索で見つかった記事名が、入力した名前と十分に近いか。
 * 架空の名前や誤字で、関係のない記事（地名だけ一致など）を使わないようにする。
 */
export function titleMatches(query: string, title: string): boolean {
  const q = normalizeText(query)
  const t = normalizeText(title.replace(/[（(].*?[）)]/g, ''))
  if (!q || !t) return false
  if (q === t) return true
  // 短い方が長い方に含まれ、短い方が長い方の6割以上の長さ
  const [short, long] = q.length <= t.length ? [q, t] : [t, q]
  if (long.includes(short) && short.length / long.length >= 0.6) return true
  return longestCommon(q, t) / Math.max(q.length, t.length) >= 0.75
}

export type TextMatch = { kind: 'full' | 'partial' | 'none'; name?: string }

/**
 * 読み取った文字に、名前の候補が含まれるか。
 * 全部そろえば full、名前の6割以上（3文字以上）が続けて読めれば partial。
 */
export function matchText(ocrText: string, candidates: string[]): TextMatch {
  const text = normalizeText(ocrText)
  if (!text) return { kind: 'none' }
  for (const c of candidates) if (text.includes(c)) return { kind: 'full', name: c }
  for (const c of candidates) {
    const l = longestCommon(text, c)
    if (l >= 3 && l / c.length >= 0.6) return { kind: 'partial', name: c }
  }
  return { kind: 'none' }
}

export type Verdict = 'several' | 'some' | 'insufficient' | 'failed'

export const VERDICT_LABEL: Record<Verdict, string> = {
  several: '一致する特徴が複数ある',
  some: '一部に一致する特徴がある',
  insufficient: '判断材料が不足している',
  failed: '照合できなかった',
}

/**
 * 1枚の写真のまとめ。公開画像との一致（流用の可能性）は別に表示し、ここには含めない
 * （公開画像と同じでも、その場所に行った証明にはならないため）。
 */
export function verdictFor(text: TextMatch, ocrOk: boolean): Verdict {
  if (!ocrOk) return 'failed'
  if (text.kind === 'full') return 'several'
  if (text.kind === 'partial') return 'some'
  return 'insufficient'
}
