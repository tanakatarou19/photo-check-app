import { getDB, STORE_NAMES, STRICT } from './db'
import { newId, nowIso } from './repo'
import type {
  CheckResult,
  Group,
  ImportSession,
  PhotoAnalysis,
  ReviewStatus,
  TeacherReview,
  Visit,
} from './types'

// 動作確認用の仮データ。実在の学校・生徒・施設を連想させない架空の名前だけを使う。
// 写真本体は含まない（ファイル名や検査結果の項目だけ）。

const NOT_RUN: CheckResult = { status: 'not_run' }

type SamplePlan = {
  groupNumber: string
  visits: { destinationName: string; visitDate: string; photos: number }[]
}

const PLAN: SamplePlan[] = [
  {
    groupNumber: '1',
    visits: [
      { destinationName: '訪問先A', visitDate: '2026-11-10', photos: 3 },
      { destinationName: '訪問先B', visitDate: '2026-11-11', photos: 2 },
    ],
  },
  {
    groupNumber: '2',
    visits: [{ destinationName: '訪問先C', visitDate: '2026-11-10', photos: 4 }],
  },
]

const REVIEW_CYCLE: (ReviewStatus | null)[] = [
  'confirmed',
  null,
  'recheck',
  'confirmed',
  'deficient',
  null,
]

export async function createSampleData(): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(STORE_NAMES, 'readwrite', STRICT)
  const now = nowIso()
  let photoIndex = 0

  for (const g of PLAN) {
    const group: Group = {
      groupId: newId(),
      groupNumber: g.groupNumber,
      createdAt: now,
      updatedAt: now,
      isSample: true,
    }
    await tx.objectStore('groups').put(group)

    for (const v of g.visits) {
      const visit: Visit = {
        visitId: newId(),
        groupId: group.groupId,
        destinationName: v.destinationName,
        visitDate: v.visitDate,
        createdAt: now,
        isSample: true,
      }
      await tx.objectStore('visits').put(visit)

      const session: ImportSession = {
        sessionId: newId(),
        groupId: group.groupId,
        visitId: visit.visitId,
        importedAt: `${v.visitDate}T18:00:00.000Z`,
        photoCount: v.photos,
        sessionStatus: 'completed',
        isSample: true,
      }
      await tx.objectStore('sessions').put(session)

      for (let i = 1; i <= v.photos; i++) {
        photoIndex++
        const hasExif = photoIndex % 3 !== 0
        const analysis: PhotoAnalysis = {
          analysisId: newId(),
          sessionId: session.sessionId,
          fileName: `sample_${String(photoIndex).padStart(3, '0')}.jpg`,
          fileType: 'image/jpeg',
          fileSize: 1_200_000 + photoIndex * 37_000,
          width: 4000,
          height: 3000,
          sha256: null,
          perceptualHash: null,
          exifStatus: hasExif ? 'present' : 'absent',
          capturedAt: hasExif ? `${v.visitDate}T0${(i % 9) + 1}:15:00` : null,
          gpsStatus: hasExif ? 'present' : 'absent',
          metadataSummary: '仮データ（実際の写真ではありません）',
          basicCheckResult: {
            status: 'done',
            summary: hasExif
              ? '撮影日時あり（仮）'
              : '撮影日時の情報なし（仮）。これだけで加工とは判断できません。',
          },
          aiResult: NOT_RUN,
          destinationResult: NOT_RUN,
          analyzedAt: session.importedAt,
          modelVersion: null,
          isSample: true,
        }
        await tx.objectStore('analyses').put(analysis)

        const status = REVIEW_CYCLE[photoIndex % REVIEW_CYCLE.length]
        if (status) {
          const review: TeacherReview = {
            reviewId: newId(),
            analysisId: analysis.analysisId,
            sessionId: session.sessionId,
            reviewStatus: status,
            comment: '',
            reviewedAt: now,
            isSample: true,
          }
          await tx.objectStore('reviews').put(review)
        }
      }
    }
  }
  await tx.done
}
