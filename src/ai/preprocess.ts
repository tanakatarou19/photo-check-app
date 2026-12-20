import { decodeHeic } from '../import/heic'
import type { DetectedFormat } from '../import/detect'
import type { ModelSpec } from './models'

const MEAN = [0.485, 0.456, 0.406]
const STD = [0.229, 0.224, 0.225]

/** 短い辺を shortEdge にそろえたときの大きさと、中央切り出しの左上位置 */
export function cropPlan(width: number, height: number, shortEdge: number, crop: number) {
  const s = shortEdge / Math.min(width, height)
  const w = Math.max(crop, Math.round(width * s))
  const h = Math.max(crop, Math.round(height * s))
  return { w, h, left: Math.floor((w - crop) / 2), top: Math.floor((h - crop) / 2) }
}

/** RGBA の画素を、モデル入力（1×3×crop×crop、0〜1 または ImageNet 正規化）に並べ替える */
export function toTensorData(rgba: Uint8ClampedArray, size: number, imagenet: boolean): Float32Array {
  const plane = size * size
  const out = new Float32Array(3 * plane)
  for (let i = 0; i < plane; i++) {
    for (let c = 0; c < 3; c++) {
      const v = rgba[i * 4 + c] / 255
      out[c * plane + i] = imagenet ? (v - MEAN[c]) / STD[c] : v
    }
  }
  return out
}

/** 画像を一度だけ開く（HEIC はブラウザが開けなければ端末内で変換） */
export async function openImage(file: Blob, format: DetectedFormat): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file)
  } catch (e) {
    if (format !== 'heic') throw e
    return createImageBitmap(await decodeHeic(file))
  }
}

/** 開いた画像から、モデル用の入力値を作る（画素はメモリ上だけで扱う） */
export async function prepareInput(image: ImageBitmap, spec: ModelSpec): Promise<Float32Array> {
  const { w, h, left, top } = cropPlan(image.width, image.height, spec.shortEdge, spec.crop)
  const resized = await createImageBitmap(image, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' })
  try {
    const canvas = new OffscreenCanvas(spec.crop, spec.crop)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('画像を処理できません')
    ctx.drawImage(resized, -left, -top)
    const { data } = ctx.getImageData(0, 0, spec.crop, spec.crop)
    return toTensorData(data, spec.crop, spec.imagenetNormalize)
  } finally {
    resized.close()
  }
}
