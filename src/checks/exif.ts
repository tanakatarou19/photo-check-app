import ExifReader from 'exifreader'

// EXIF・XMP から確認に使う最小限の情報だけを取り出す。
// 位置情報（緯度・経度）は呼び出し側でメモリ上だけに保持し、保存しない。

export type ExifInfo = {
  status: 'present' | 'absent' | 'unreadable'
  /** 撮影日時（EXIF DateTimeOriginal。タイムゾーンは不明なことが多い） */
  capturedAt: string | null
  /** ファイル内の更新日時（EXIF DateTime） */
  modifiedAt: string | null
  make: string | null
  model: string | null
  /** 編集・生成ソフト（EXIF Software / XMP CreatorTool） */
  software: string | null
  gps: { latitude: number; longitude: number } | null
  /** EXIF の向き（1〜8、なければ 1） */
  orientation: number
}

type Tag = { description?: unknown; value?: unknown } | undefined

const text = (t: Tag): string | null => {
  const d = t?.description
  if (typeof d !== 'string') return null
  const s = d.replace(/\0/g, '').trim()
  return s ? s : null
}

/** "2026:11:10 09:15:00" → "2026-11-10 09:15:00" */
export function normalizeExifDate(s: string | null): string | null {
  if (!s) return null
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(s)
  if (!m) return null
  if (m[1] === '0000') return null
  return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`
}

export function extractExif(buffer: ArrayBuffer): ExifInfo {
  let tags: ReturnType<typeof ExifReader.load> extends infer T ? T : never
  try {
    tags = ExifReader.load(buffer, { expanded: true, includeUnknown: false }) as never
  } catch (e) {
    // メタデータが見つからない場合も例外になる
    if (e instanceof Error && e.name === 'MetadataMissingError') return empty('absent')
    return empty('unreadable')
  }
  const t = tags as unknown as {
    exif?: Record<string, Tag>
    xmp?: Record<string, Tag>
    gps?: { Latitude?: number; Longitude?: number }
  }
  const exif = t.exif ?? {}
  const xmp = t.xmp ?? {}
  const hasExif = Object.keys(exif).length > 0
  const lat = t.gps?.Latitude
  const lon = t.gps?.Longitude
  const gps =
    typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0)
      ? { latitude: lat, longitude: lon }
      : null
  const info: ExifInfo = {
    status: hasExif ? 'present' : 'absent',
    capturedAt: normalizeExifDate(text(exif.DateTimeOriginal) ?? text(exif.DateTimeDigitized)),
    modifiedAt: normalizeExifDate(text(exif.DateTime)),
    make: text(exif.Make),
    model: text(exif.Model),
    software: text(exif.Software) ?? text(xmp.CreatorTool),
    gps,
    orientation: orientationOf(exif.Orientation),
  }
  return info
}

function orientationOf(t: Tag): number {
  const v = t?.value
  return typeof v === 'number' && v >= 1 && v <= 8 ? v : 1
}

function empty(status: ExifInfo['status']): ExifInfo {
  return { status, capturedAt: null, modifiedAt: null, make: null, model: null, software: null, gps: null, orientation: 1 }
}
