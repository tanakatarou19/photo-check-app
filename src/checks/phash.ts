// 知覚ハッシュ（pHash）：32×32 の濃淡画像に DCT をかけ、低周波 8×8 の係数が
// 中央値より大きいかどうかを 64 ビットで表す。縮小・再圧縮には強く、トリミングや大きな加工には弱い。

export const PHASH_INPUT = 32
const LOW = 8

const COS: number[][] = (() => {
  const t: number[][] = []
  for (let u = 0; u < LOW; u++) {
    t.push([])
    for (let x = 0; x < PHASH_INPUT; x++) t[u].push(Math.cos(((2 * x + 1) * u * Math.PI) / (2 * PHASH_INPUT)))
  }
  return t
})()

/** RGBA（32×32）→ 濃淡 */
export function toGray(rgba: Uint8ClampedArray | Uint8Array): Float64Array {
  const n = PHASH_INPUT * PHASH_INPUT
  if (rgba.length < n * 4) throw new Error('画素数が足りません')
  const g = new Float64Array(n)
  for (let i = 0; i < n; i++) g[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]
  return g
}

/** 濃淡（32×32）→ 16桁の16進文字列 */
export function phashFromGray(gray: Float64Array): string {
  const N = PHASH_INPUT
  // 行方向 → 列方向の順に、必要な低周波成分だけ計算する
  const rows = new Float64Array(N * LOW)
  for (let y = 0; y < N; y++)
    for (let u = 0; u < LOW; u++) {
      let s = 0
      for (let x = 0; x < N; x++) s += gray[y * N + x] * COS[u][x]
      rows[y * LOW + u] = s
    }
  const coef: number[] = []
  for (let v = 0; v < LOW; v++)
    for (let u = 0; u < LOW; u++) {
      let s = 0
      for (let y = 0; y < N; y++) s += rows[y * LOW + u] * COS[v][y]
      coef.push(s)
    }
  // 直流成分（明るさ全体）を除いた中央値で2値化する
  const ac = coef.slice(1).sort((a, b) => a - b)
  const median = (ac[31] + ac[32]) / 2
  let hex = ''
  for (let i = 0; i < 64; i += 4) {
    let nibble = 0
    for (let b = 0; b < 4; b++) nibble = (nibble << 1) | (coef[i + b] > median ? 1 : 0)
    hex += nibble.toString(16)
  }
  return hex
}

const POP = Array.from({ length: 16 }, (_, i) => (i & 1) + ((i >> 1) & 1) + ((i >> 2) & 1) + ((i >> 3) & 1))

/** 2つの pHash の違い（0〜64、小さいほど似ている） */
export function hammingDistance(a: string, b: string): number {
  if (a.length !== b.length) throw new Error('長さが違います')
  let d = 0
  for (let i = 0; i < a.length; i++) d += POP[parseInt(a[i], 16) ^ parseInt(b[i], 16)]
  return d
}
