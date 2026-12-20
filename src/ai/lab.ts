// 第5段階の検証画面で使う、評価結果の集計（保存はしない）
import type { AiMetaResult } from '../checks/aiMeta'
import { MODELS, type ModelId } from './models'

export type Category = 'real' | 'edited' | 'generated'

export const CATEGORY_LABEL: Record<Category, string> = {
  real: '実写（加工なし）',
  edited: 'AI編集',
  generated: 'AI生成',
}

export type LabRow = {
  no: number
  category: Category
  format: string
  width: number
  height: number
  meta: AiMetaResult | null
  scores: Partial<Record<ModelId, { probability: number; ms: number }>>
  error?: string
}

/** 「AIの可能性あり」と出たか（しきい値以上） */
export const flagged = (row: LabRow, id: ModelId) => {
  const s = row.scores[id]
  return s ? s.probability >= MODELS[id].threshold : null
}

export const metaFlagged = (row: LabRow) => (row.meta ? row.meta.digitalSource !== 'none' || row.meta.c2pa : null)

export type SummaryCell = { total: number; flagged: number }

/** 区分ごと・判定方法ごとに「AIの可能性あり」とした件数を数える */
export function summarize(rows: LabRow[], ids: ModelId[]) {
  const methods = ['meta', ...ids] as const
  const out = {} as Record<Category, Record<string, SummaryCell>>
  for (const c of Object.keys(CATEGORY_LABEL) as Category[]) {
    out[c] = {}
    for (const m of methods) {
      let total = 0
      let hit = 0
      for (const r of rows) {
        if (r.category !== c) continue
        const f = m === 'meta' ? metaFlagged(r) : flagged(r, m)
        if (f === null) continue
        total++
        if (f) hit++
      }
      out[c][m] = { total, flagged: hit }
    }
  }
  return out
}

/** 表計算ソフトに貼り付けられる形（ファイル名は含めない） */
export function toTsv(rows: LabRow[], ids: ModelId[]): string {
  const head = ['番号', '区分', '形式', '幅', '高さ', 'AI記録', 'C2PA', ...ids.flatMap((id) => [`${id}確率`, `${id}判定`, `${id}ms`]), 'エラー']
  const lines = rows.map((r) => [
    r.no,
    CATEGORY_LABEL[r.category],
    r.format,
    r.width,
    r.height,
    r.meta?.digitalSource ?? '',
    r.meta ? (r.meta.c2pa ? 'あり' : 'なし') : '',
    ...ids.flatMap((id) => {
      const s = r.scores[id]
      return s ? [s.probability.toFixed(3), flagged(r, id) ? '可能性あり' : '-', Math.round(s.ms)] : ['', '', '']
    }),
    r.error ?? '',
  ])
  return [head, ...lines].map((l) => l.join('\t')).join('\n')
}
