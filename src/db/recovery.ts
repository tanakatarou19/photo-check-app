import { getDB, STRICT } from './db'
import { nowIso } from './repo'

export const INTERRUPTED_MESSAGE =
  '検査の途中でアプリが終了したため中断しました。写真は保存していないため、再度取り込むと検査できます'

/**
 * 起動時の後片付け。起動直後はメモリ上に写真が無いので、
 * 「未実行」「実行中」のまま残った基本検査は、前回の強制終了等で中断したものとして記録する。
 */
export async function markInterruptedChecks(): Promise<number> {
  const db = await getDB()
  const tx = db.transaction('analyses', 'readwrite', STRICT)
  let n = 0
  let cursor = await tx.store.openCursor()
  while (cursor) {
    const a = cursor.value
    if (!a.isSample && (a.basicCheckResult.status === 'not_run' || a.basicCheckResult.status === 'running')) {
      await cursor.update({ ...a, basicCheckResult: { status: 'error', summary: INTERRUPTED_MESSAGE }, analyzedAt: nowIso() })
      n++
    }
    cursor = await cursor.continue()
  }
  await tx.done
  return n
}
