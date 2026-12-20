// 写真に写った看板などの文字を端末内で読み取る（tesseract.js、日本語）。
// 部品と文字データはアプリと同じ公開場所から読み込み、外部の配信サイトは使わない。
import type { Worker } from 'tesseract.js'

const OCR_MAX_SIDE = 1600
const base = () => new URL(import.meta.env.BASE_URL + 'ocr/', location.origin).href

export type OcrResult = { text: string; ms: number }

export async function createOcr(): Promise<{ read: (image: ImageBitmap) => Promise<OcrResult>; close: () => Promise<void> }> {
  const { createWorker, OEM } = await import('tesseract.js')
  const worker: Worker = await createWorker('jpn', OEM.LSTM_ONLY, {
    workerPath: base() + 'worker.min.js',
    corePath: base() + 'core/',
    langPath: base() + 'lang',
    gzip: true,
    // 文字データを IndexedDB 等に残さない
    cacheMethod: 'none',
    workerBlobURL: false,
  })
  return {
    read: async (image) => {
      const t = performance.now()
      const s = Math.min(1, OCR_MAX_SIDE / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(image.width * s)
      canvas.height = Math.round(image.height * s)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('画像を処理できません')
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      try {
        const { data } = await worker.recognize(canvas)
        return { text: data.text, ms: performance.now() - t }
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    },
    close: async () => {
      await worker.terminate()
    },
  }
}
