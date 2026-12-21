import { errorMessage } from '../errors'
import { importSession, type CheckRunner } from '../import/session'
import { computeBasic, markCheckError, saveBasicResult } from './runner'

export const defaultCheckRunner: CheckRunner = async (analysisId, file, format) => {
  try {
    const r = await computeBasic(file, format)
    await saveBasicResult(analysisId, r)
    return { gps: r.exif.gps }
  } catch (e) {
    await markCheckError(analysisId, `検査に失敗しました：${errorMessage(e)}`)
    throw e
  }
}

// 検査の途中でセッションを終えた写真は「中断」として記録する（写真がもう無いため再検査には再取り込みが必要）
importSession.onInterrupted = (ids) => {
  for (const id of ids) void markCheckError(id, '検査の途中で取り込みセッションを終了したため中断しました。再度取り込むと検査できます')
}
