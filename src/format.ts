import type { DeleteResult } from './db/repo'
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/** 削除した件数の説明 */
export const deletedSummary = (r: DeleteResult) =>
  `取り込み ${r.sessions} 件、写真の解析結果 ${r.analyses} 件、判定 ${r.reviews} 件を削除しました。` +
  (r.groups || r.visits ? `（使われなくなったグループ ${r.groups} 件・訪問先 ${r.visits} 件も削除）` : '')

/** 長いファイル名の真ん中を「…」で省略する（先頭と、拡張子を含む末尾を残す） */
export function shortenFileName(name: string, max = 24): string {
  const chars = [...name]
  if (chars.length <= max) return name
  const tail = Math.min(10, Math.max(6, max - 14))
  const head = max - tail - 1
  return chars.slice(0, head).join('') + '…' + chars.slice(-tail).join('')
}
