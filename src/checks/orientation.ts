import { PHASH_INPUT } from './phash'

// EXIF の向き（Orientation 1〜8）。ブラウザが向きを反映しない端末でも、
// 同じ写真の「縦向きのまま保存したもの」と「回転済みのもの」が同じ pHash になるようにする。

// 2×1 ピクセル・Orientation=6 の極小 JPEG。デコード後に 1×2 になれば、ブラウザが向きを反映している
const PROBE =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAABAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDFoooryz7w/9k='

let probe: Promise<boolean> | null = null

/** ブラウザが createImageBitmap で EXIF の向きを反映するか（1回だけ調べる） */
export function browserAppliesOrientation(): Promise<boolean> {
  probe ??= (async () => {
    try {
      const bytes = Uint8Array.from(atob(PROBE), (c) => c.charCodeAt(0))
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
      const applied = bmp.width === 1 && bmp.height === 2
      bmp.close()
      return applied
    } catch {
      return true
    }
  })()
  return probe
}

/** 正方形（32×32）の濃淡画像に、保存時の向き→表示の向きの変換をかける */
export function orientSquare(src: Float64Array, orientation: number): Float64Array {
  const N = PHASH_INPUT
  if (orientation < 2 || orientation > 8) return src
  const out = new Float64Array(N * N)
  const m = N - 1
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let sx: number
      let sy: number
      switch (orientation) {
        case 2: [sx, sy] = [m - x, y]; break
        case 3: [sx, sy] = [m - x, m - y]; break
        case 4: [sx, sy] = [x, m - y]; break
        case 5: [sx, sy] = [y, x]; break
        case 6: [sx, sy] = [y, m - x]; break
        case 7: [sx, sy] = [m - y, m - x]; break
        default: [sx, sy] = [m - y, x]; break // 8
      }
      out[y * N + x] = src[sy * N + sx]
    }
  return out
}

/** 向き 5〜8 は幅と高さが入れ替わる */
export const swapsAxes = (orientation: number) => orientation >= 5 && orientation <= 8
