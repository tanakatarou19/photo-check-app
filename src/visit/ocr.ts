// 写真に写った看板などの文字を端末内で読み取る（tesseract.js、日本語）。
// 部品と文字データはアプリと同じ公開場所から読み込み、外部の配信サイトは使わない。
import type { Worker } from 'tesseract.js'

const OCR_MAX_SIDE = 1600
const base = () => new URL(import.meta.env.BASE_URL + 'ocr/', location.origin).href

/** この確からしさ（0〜100）未満の語は、模様などを文字と見誤ったものとして表示から外す */
export const MIN_WORD_CONFIDENCE = 60

/** 読み取った文字。text はすべて、clearText は確からしい語だけ */
export type OcrResult = { text: string; clearText: string; dropped: number; ms: number }

type Line = { words: { text: string; confidence: number }[] }
type Block = { paragraphs: { lines: Line[] }[] }

/** 確からしい語だけを行ごとにつなぐ */
export function confidentText(blocks: Block[] | null | undefined, min = MIN_WORD_CONFIDENCE): { text: string; dropped: number } {
  const lines: string[] = []
  let dropped = 0
  for (const b of blocks ?? [])
    for (const p of b.paragraphs)
      for (const l of p.lines) {
        // 記号だけの語（模様の見誤りが多い）も外す
        const kept = l.words.filter((w) => w.confidence >= min && !/^[\s\p{P}\p{S}]*$/u.test(w.text))
        dropped += l.words.length - kept.length
        if (kept.length) lines.push(kept.map((w) => w.text).join(' '))
      }
  return { text: lines.join('\n'), dropped }
}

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
        const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true })
        const clear = confidentText(data.blocks as Block[] | null)
        return { text: data.text, clearText: clear.text, dropped: clear.dropped, ms: performance.now() - t }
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
