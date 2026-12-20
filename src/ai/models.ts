// 端末内で動かす AI 生成画像の判定モデル（第5段階の実現性検証用）。
// モデルはアプリと同じ場所から読み込み、写真や特徴値は外部に送らない。

export type ModelId = 'detectra-v1' | 'pe-tiny'

export type ModelSpec = {
  id: ModelId
  label: string
  license: string
  sizeMB: number
  file: string
  sha256: string
  inputName: string
  /** 短い辺をこの長さに縮小してから中央を crop×crop で切り出す */
  shortEdge: number
  crop: number
  /** ImageNet の平均・標準偏差で正規化するか */
  imagenetNormalize: boolean
  /** 出力から「AIで生成された確率」を求める */
  toProbability: (out: Float32Array) => number
  /** この値以上を「AI生成の可能性が高い」とする（モデル作者の推奨値） */
  threshold: number
  source: string
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))

export const MODELS: Record<ModelId, ModelSpec> = {
  'detectra-v1': {
    id: 'detectra-v1',
    label: 'detectra-v1（ViT-S、精度重視）',
    license: 'MIT',
    sizeMB: 44,
    file: 'models/detectra-v1/model.onnx',
    sha256: '1414b9aafaa01a644ed706224973f09b53a1388282104409862df9893b1b962b',
    inputName: 'pixel_values',
    shortEdge: 440,
    crop: 384,
    imagenetNormalize: true,
    toProbability: (o) => sigmoid(o[0]),
    threshold: 0.65,
    source: 'https://huggingface.co/TensorFold/detectra-v1',
  },
  'pe-tiny': {
    id: 'pe-tiny',
    label: 'pe_tiny（PE-Core T16、軽量）',
    license: 'Apache-2.0',
    sizeMB: 12.5,
    file: 'models/pe-tiny/model.onnx',
    sha256: '87cf796d2ca7cd20039e17c4be40ff4559f58d16d29410e38e3fb8234e60c10e',
    inputName: 'image',
    shortEdge: 256,
    crop: 256,
    imagenetNormalize: false,
    // 出力は [fake, real] のロジット
    toProbability: (o) => {
      const m = Math.max(o[0], o[1])
      const a = Math.exp(o[0] - m)
      const b = Math.exp(o[1] - m)
      return a / (a + b)
    },
    threshold: 0.5,
    source: 'https://huggingface.co/Deckard618/imdet',
  },
}
