/** SHA-256（16進）。HTTPS 等の安全な接続でのみ使える */
export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('この接続では SHA-256 を計算できません（HTTPS が必要です）')
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
