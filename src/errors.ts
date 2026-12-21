/** エラーを先生に分かる日本語にする */
export function errorMessage(e: unknown): string {
  const name = (e as { name?: string } | null)?.name
  if (name === 'QuotaExceededError' || (e instanceof DOMException && e.code === 22))
    return '端末の保存容量が足りません。確認が終わった取り込みを削除するか、端末の空き容量を増やしてください'
  if (e instanceof TypeError && /fetch|network/i.test(e.message)) return 'インターネットに接続できませんでした'
  if (name === 'AbortError') return '処理が中断されました'
  const msg = e instanceof Error ? e.message : String(e ?? '')
  return msg || (name ? `不明なエラー（${name}）` : '不明なエラー')
}
