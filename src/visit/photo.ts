import { detectFormat, FORMAT_LABEL, SUPPORTED_FORMATS } from '../import/detect'
import { decodeHeic } from '../import/heic'
import { readPixels } from '../checks/pixels'
import { phashFromGray } from '../checks/phash'

/** 試験用の写真を開いて、形式・pHash・画像（文字読み取り用）を得る。呼び出し側で image.close() すること */
export async function openPhoto(file: File) {
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer())
  const format = detectFormat(head)
  if (!SUPPORTED_FORMATS.includes(format)) throw new Error('対応していない形式です')
  const { gray } = await readPixels(file, format)
  let image: ImageBitmap
  try {
    image = await createImageBitmap(file)
  } catch (e) {
    if (format !== 'heic') throw e
    image = await createImageBitmap(await decodeHeic(file))
  }
  return { format: FORMAT_LABEL[format], phash: phashFromGray(gray), image }
}
