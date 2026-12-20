// IndexedDB に保存するデータの型（SPEC.md 9章）
// 写真本体・Blob・サムネイルを入れる項目は作らない（SPEC.md 10.1）。

export type SessionStatus = 'in_progress' | 'completed' | 'cancelled' | 'error'
export type CheckStatus = 'not_run' | 'running' | 'done' | 'error'
export type ExifStatus = 'present' | 'absent' | 'unreadable' | 'unknown'
export type GpsStatus = 'present' | 'absent' | 'unknown'
export type ReviewStatus = 'confirmed' | 'recheck' | 'deficient'

/** 動作確認用の仮データには true を付け、仮データだけを削除できるようにする */
type SampleFlag = { isSample?: boolean }

export type Group = SampleFlag & {
  groupId: string
  groupNumber: string
  createdAt: string
  updatedAt: string
}

export type Visit = SampleFlag & {
  visitId: string
  groupId: string
  destinationName: string
  /** YYYY-MM-DD */
  visitDate: string
  createdAt: string
}

export type ImportSession = SampleFlag & {
  sessionId: string
  groupId: string
  visitId: string
  importedAt: string
  photoCount: number
  sessionStatus: SessionStatus
}

export type CheckResult = {
  status: CheckStatus
  /** 結果の要約（断定表現は使わない） */
  summary?: string
}

export type PhotoAnalysis = SampleFlag & {
  analysisId: string
  sessionId: string
  fileName: string
  fileType: string
  fileSize: number
  width: number | null
  height: number | null
  sha256: string | null
  perceptualHash: string | null
  exifStatus: ExifStatus
  capturedAt: string | null
  gpsStatus: GpsStatus
  metadataSummary: string | null
  /** EXIF 等から読んだ補助情報（位置の緯度・経度は保存しない） */
  metadata?: {
    make: string | null
    model: string | null
    software: string | null
    /** ファイル内の更新日時（EXIF DateTime） */
    modifiedAt: string | null
  }
  basicCheckResult: CheckResult
  aiResult: CheckResult
  destinationResult: CheckResult
  analyzedAt: string | null
  modelVersion: string | null
}

export type TeacherReview = SampleFlag & {
  reviewId: string
  /** 写真単位の判定。セッション単位の判定では null */
  analysisId: string | null
  sessionId: string
  reviewStatus: ReviewStatus
  comment: string
  reviewedAt: string
}

export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  confirmed: '確認済み',
  recheck: '要再確認',
  deficient: '不備あり',
}

export const CHECK_STATUS_LABEL: Record<CheckStatus, string> = {
  not_run: '未実行',
  running: '実行中',
  done: '完了',
  error: 'エラー',
}

export const SESSION_STATUS_LABEL: Record<SessionStatus, string> = {
  in_progress: '取り込み中',
  completed: '完了',
  cancelled: 'キャンセル',
  error: 'エラー',
}
