import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  Group,
  ImportSession,
  PhotoAnalysis,
  TeacherReview,
  Visit,
} from './types'

export const DB_NAME = 'photo-check-app'
/** スキーマを変えるときは版を上げ、upgrade に移行処理を追加してテストする */
export const DB_VERSION = 1

export interface PhotoCheckDB extends DBSchema {
  groups: { key: string; value: Group; indexes: { byGroupNumber: string } }
  visits: { key: string; value: Visit; indexes: { byGroupId: string } }
  sessions: {
    key: string
    value: ImportSession
    indexes: { byGroupId: string; byVisitId: string }
  }
  analyses: {
    key: string
    value: PhotoAnalysis
    indexes: { bySessionId: string; bySha256: string }
  }
  reviews: {
    key: string
    value: TeacherReview
    indexes: { byAnalysisId: string; bySessionId: string }
  }
}

export type StoreName = 'groups' | 'visits' | 'sessions' | 'analyses' | 'reviews'
export const STORE_NAMES: StoreName[] = [
  'groups',
  'visits',
  'sessions',
  'analyses',
  'reviews',
]

let dbPromise: Promise<IDBPDatabase<PhotoCheckDB>> | null = null

export function getDB(): Promise<IDBPDatabase<PhotoCheckDB>> {
  dbPromise ??= openDB<PhotoCheckDB>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('groups', { keyPath: 'groupId' }).createIndex(
          'byGroupNumber',
          'groupNumber',
        )
        db.createObjectStore('visits', { keyPath: 'visitId' }).createIndex(
          'byGroupId',
          'groupId',
        )
        const sessions = db.createObjectStore('sessions', {
          keyPath: 'sessionId',
        })
        sessions.createIndex('byGroupId', 'groupId')
        sessions.createIndex('byVisitId', 'visitId')
        const analyses = db.createObjectStore('analyses', {
          keyPath: 'analysisId',
        })
        analyses.createIndex('bySessionId', 'sessionId')
        analyses.createIndex('bySha256', 'sha256')
        const reviews = db.createObjectStore('reviews', { keyPath: 'reviewId' })
        reviews.createIndex('byAnalysisId', 'analysisId')
        reviews.createIndex('bySessionId', 'sessionId')
      }
    },
    blocked() {
      // 別タブで古い版を開いている場合
      console.warn('データベースの更新が他のタブで止められています')
    },
  })
  return dbPromise
}

/** テスト用：接続を閉じて次回に開き直す */
export async function closeDB(): Promise<void> {
  if (!dbPromise) return
  const db = await dbPromise
  db.close()
  dbPromise = null
}

/**
 * 書き込みはディスクへの書き込み完了まで待つ（Chrome の既定は relaxed で、
 * 直後にアプリが強制終了されると保存内容が失われることがある）
 */
export const STRICT = { durability: 'strict' } as const
