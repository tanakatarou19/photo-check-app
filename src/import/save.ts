import { getDB, STRICT } from '../db/db'
import { newId, nowIso } from '../db/repo'
import type { Group, ImportSession, PhotoAnalysis, Visit } from '../db/types'
import type { ImportItem, ImportMeta } from './session'

export const normalizeGroupNumber = (s: string) => s.normalize('NFKC').trim()
export const normalizeName = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ')

export function validateMeta(m: ImportMeta): string[] {
  const errors: string[] = []
  if (!normalizeGroupNumber(m.groupNumber)) errors.push('グループ番号を入力してください')
  if (normalizeGroupNumber(m.groupNumber).length > 20) errors.push('グループ番号は20文字以内にしてください')
  if (!normalizeName(m.destinationName)) errors.push('訪問先を入力してください')
  if (normalizeName(m.destinationName).length > 100) errors.push('訪問先は100文字以内にしてください')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(m.visitDate)) errors.push('訪問日を選んでください')
  return errors
}

/**
 * 取り込み結果を保存する。保存するのはグループ・訪問先・訪問日・枚数と、
 * 成功した写真のファイル名・形式・サイズだけ。写真本体は保存しない。
 * 同じグループ番号・同じ訪問先と訪問日は既存の記録を使い回す。
 */
export async function saveImport(
  meta: ImportMeta,
  items: ImportItem[],
): Promise<{ sessionId: string; analysisIdByItem: Map<string, string> }> {
  const ok = items.filter((i) => i.status === 'ok')
  if (ok.length === 0) throw new Error('読み込めた写真がありません')
  const groupNumber = normalizeGroupNumber(meta.groupNumber)
  const destinationName = normalizeName(meta.destinationName)
  const now = nowIso()

  const db = await getDB()
  const tx = db.transaction(['groups', 'visits', 'sessions', 'analyses'], 'readwrite', STRICT)

  let group: Group | undefined = (
    await tx.objectStore('groups').index('byGroupNumber').getAll(groupNumber)
  ).find((g) => !g.isSample)
  if (group) {
    group = { ...group, updatedAt: now }
  } else {
    group = { groupId: newId(), groupNumber, createdAt: now, updatedAt: now }
  }
  await tx.objectStore('groups').put(group)

  let visit: Visit | undefined = (
    await tx.objectStore('visits').index('byGroupId').getAll(group.groupId)
  ).find((v) => v.destinationName === destinationName && v.visitDate === meta.visitDate)
  if (!visit) {
    visit = {
      visitId: newId(),
      groupId: group.groupId,
      destinationName,
      visitDate: meta.visitDate,
      createdAt: now,
    }
    await tx.objectStore('visits').put(visit)
  }

  const session: ImportSession = {
    sessionId: newId(),
    groupId: group.groupId,
    visitId: visit.visitId,
    importedAt: now,
    photoCount: ok.length,
    sessionStatus: 'completed',
  }
  await tx.objectStore('sessions').put(session)

  const analysisIdByItem = new Map<string, string>()
  for (const item of ok) {
    const a: PhotoAnalysis = {
      analysisId: newId(),
      sessionId: session.sessionId,
      fileName: item.fileName,
      fileType: item.fileType || (item.format ? `image/${item.format}` : ''),
      fileSize: item.fileSize,
      width: null,
      height: null,
      sha256: null,
      perceptualHash: null,
      exifStatus: 'unknown',
      capturedAt: null,
      gpsStatus: 'unknown',
      metadataSummary: null,
      basicCheckResult: { status: 'not_run' },
      aiResult: { status: 'not_run' },
      destinationResult: { status: 'not_run' },
      analyzedAt: null,
      modelVersion: null,
    }
    await tx.objectStore('analyses').put(a)
    analysisIdByItem.set(item.id, a.analysisId)
  }
  await tx.done
  return { sessionId: session.sessionId, analysisIdByItem }
}

/** 入力候補：登録済みのグループ番号と、グループごとの訪問先 */
export async function loadSuggestions(): Promise<{
  groupNumbers: string[]
  destinationsByGroup: Map<string, string[]>
}> {
  const db = await getDB()
  const [groups, visits] = await Promise.all([db.getAll('groups'), db.getAll('visits')])
  const real = groups.filter((g) => !g.isSample)
  const byId = new Map(real.map((g) => [g.groupId, g.groupNumber]))
  const destinationsByGroup = new Map<string, string[]>()
  for (const v of visits) {
    const num = byId.get(v.groupId)
    if (!num) continue
    const list = destinationsByGroup.get(num) ?? []
    if (!list.includes(v.destinationName)) list.push(v.destinationName)
    destinationsByGroup.set(num, list)
  }
  const groupNumbers = [...new Set(real.map((g) => g.groupNumber))].sort((a, b) =>
    a.localeCompare(b, 'ja', { numeric: true }),
  )
  return { groupNumbers, destinationsByGroup }
}
