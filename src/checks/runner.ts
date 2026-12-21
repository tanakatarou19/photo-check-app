import { getDB, STRICT } from '../db/db'
import { nowIso } from '../db/repo'
import type { PhotoAnalysis } from '../db/types'
import type { DetectedFormat } from '../import/detect'
import { findAiMetadata, type AiMetaResult } from './aiMeta'
import { extractExif, type ExifInfo } from './exif'
import { sha256Hex } from './hash'
import { phashFromGray } from './phash'
import { readPixels } from './pixels'

export type CheckInput = { analysisId: string; file: File; format: DetectedFormat }

export type BasicResult = {
  sha256: string | null
  perceptualHash: string | null
  width: number | null
  height: number | null
  exif: ExifInfo
  aiMeta: AiMetaResult
  errors: string[]
}

/** 1枚分の基本検査。部分的に失敗しても取れた情報は返す */
export async function computeBasic(file: File, format: DetectedFormat): Promise<BasicResult> {
  const errors: string[] = []
  const buffer = await file.arrayBuffer()
  let sha256: string | null = null
  try {
    sha256 = await sha256Hex(buffer)
  } catch (e) {
    errors.push(e instanceof Error ? e.message : 'SHA-256 を計算できませんでした')
  }
  const exif = extractExif(buffer)
  const aiMeta = findAiMetadata(buffer)
  let width: number | null = null
  let height: number | null = null
  let perceptualHash: string | null = null
  try {
    const px = await readPixels(file, format, exif.orientation)
    width = px.width
    height = px.height
    perceptualHash = phashFromGray(px.gray)
  } catch {
    errors.push('画像を開けず、類似画像の指標を計算できませんでした')
  }
  return { sha256, perceptualHash, width, height, exif, aiMeta, errors }
}

/** AI 編集・生成の記録の要約（断定しない） */
export function summarizeAiMeta(m: AiMetaResult): string {
  if (m.digitalSource === 'composite') return 'AIによる編集・合成の記録あり'
  if (m.digitalSource === 'generated') return 'AIによる生成の記録あり'
  if (m.c2pa) return '来歴情報（C2PA）あり。AIの記録は見つかりませんでした'
  return 'AIの記録なし（記録は消えることがあり、AIを使っていない証明にはなりません）'
}

export function summarize(r: BasicResult): string {
  const notes: string[] = []
  if (r.exif.status === 'absent') notes.push('EXIF なし（SNS・変換・スクリーンショット等で消えることがあり、これだけで加工とは言えません）')
  if (r.exif.status === 'unreadable') notes.push('EXIF を読み取れませんでした')
  if (r.exif.status === 'present' && !r.exif.capturedAt) notes.push('撮影日時の記録なし')
  if (r.exif.software) notes.push(`ソフトの記録あり：${r.exif.software}`)
  notes.push(...r.errors)
  return notes.join('／') || '特記事項なし'
}

/** 検査結果を保存する（写真本体・緯度経度は保存しない） */
export async function saveBasicResult(analysisId: string, r: BasicResult): Promise<PhotoAnalysis> {
  const db = await getDB()
  const tx = db.transaction('analyses', 'readwrite', STRICT)
  const cur = await tx.store.get(analysisId)
  if (!cur) throw new Error('解析結果が見つかりません')
  const next: PhotoAnalysis = {
    ...cur,
    sha256: r.sha256,
    perceptualHash: r.perceptualHash,
    width: r.width,
    height: r.height,
    exifStatus: r.exif.status,
    capturedAt: r.exif.capturedAt,
    gpsStatus: r.exif.status === 'unreadable' ? 'unknown' : r.exif.gps ? 'present' : 'absent',
    metadata: {
      make: r.exif.make,
      model: r.exif.model,
      software: r.exif.software,
      modifiedAt: r.exif.modifiedAt,
    },
    metadataSummary: [r.exif.make, r.exif.model].filter(Boolean).join(' ') || null,
    basicCheckResult: {
      status: r.sha256 || r.perceptualHash ? 'done' : 'error',
      summary: summarize(r),
    },
    aiResult: { status: 'done', summary: summarizeAiMeta(r.aiMeta) },
    aiMeta: { digitalSource: r.aiMeta.digitalSource, c2pa: r.aiMeta.c2pa },
    analyzedAt: nowIso(),
  }
  await tx.store.put(next)
  await tx.done
  return next
}

export async function markCheckError(analysisId: string, message: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('analyses', 'readwrite', STRICT)
  const cur = await tx.store.get(analysisId)
  if (cur) await tx.store.put({ ...cur, basicCheckResult: { status: 'error', summary: message }, analyzedAt: nowIso() })
  await tx.done
}
