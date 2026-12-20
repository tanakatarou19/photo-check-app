// ファイル先頭のバイト列から画像形式を判定する（拡張子やMIMEは偽装・欠落があるため参考扱い）

export type DetectedFormat = 'jpeg' | 'png' | 'webp' | 'heic' | 'unknown'

export const SUPPORTED_FORMATS: DetectedFormat[] = ['jpeg', 'png', 'webp', 'heic']

export const FORMAT_LABEL: Record<DetectedFormat, string> = {
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  heic: 'HEIC/HEIF',
  unknown: '不明',
}

const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1', 'avif'])

export function detectFormat(head: Uint8Array): DetectedFormat {
  const b = head
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  )
    return 'png'
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  if (b.length >= 12 && ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12)
    if (HEIF_BRANDS.has(brand)) return brand === 'avif' ? 'unknown' : 'heic'
  }
  return 'unknown'
}

/** 1枚あたりの上限。これを超えるとメモリ不足の恐れがあるため読み込まない */
export const MAX_FILE_BYTES = 50 * 1024 * 1024
