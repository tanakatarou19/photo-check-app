import type { DetectedFormat } from '../import/detect'
import { decodeHeic } from '../import/heic'
import { PHASH_INPUT, toGray } from './phash'

/** 画像を開いて、幅・高さと pHash 用の 32×32 濃淡を得る。大きな画像も一度だけデコードしてすぐ閉じる */
export async function readPixels(file: Blob, format: DetectedFormat): Promise<{ width: number; height: number; gray: Float64Array }> {
  let full: ImageBitmap
  try {
    full = await createImageBitmap(file)
  } catch (e) {
    if (format !== 'heic') throw e
    full = await createImageBitmap(await decodeHeic(file))
  }
  try {
    const small = await createImageBitmap(full, {
      resizeWidth: PHASH_INPUT,
      resizeHeight: PHASH_INPUT,
      resizeQuality: 'high',
    })
    try {
      const canvas = new OffscreenCanvas(PHASH_INPUT, PHASH_INPUT)
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) throw new Error('画像を処理できません')
      ctx.drawImage(small, 0, 0)
      const { data } = ctx.getImageData(0, 0, PHASH_INPUT, PHASH_INPUT)
      return { width: full.width, height: full.height, gray: toGray(data) }
    } finally {
      small.close()
    }
  } finally {
    full.close()
  }
}
