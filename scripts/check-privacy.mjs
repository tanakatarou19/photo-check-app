// 写真を永続化・外部送信しうるコードが src に入っていないことを確認する。
// 使い方: node scripts/check-privacy.mjs
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', 'src')
const rules = [
  [/URL\.createObjectURL/, 'Object URL を作っている（解放漏れの恐れ）'],
  [/\b(localStorage|sessionStorage)\.(setItem|getItem)/, 'localStorage / sessionStorage を使っている'],
  [/\bcaches\.(open|put)|cache\.put\(/, 'Cache Storage に書き込んでいる'],
  [/readAsDataURL|toDataURL\(|\.toBlob\(/, '画像を data URL / Blob に書き出している'],
  [/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket\(/, '通信している（写真・特徴値の外部送信の恐れ）'],
  [/getDirectory\(\)\.|createWritable/, 'ファイル保存領域（OPFS）に書き込んでいる'],
]
// 監査処理は読み取りのみなので caches.open を許可する
// 訪問先の公開情報の取得（訪問先の名前だけを送る）は wiki.ts に限って fetch を許可する
const allow = { 'audit.ts': [2], 'visit/wiki.ts': [4] }

const errors = []
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else if (/\.(ts|tsx)$/.test(e.name)) {
      const src = fs.readFileSync(p, 'utf-8')
      rules.forEach(([re, msg], i) => {
        if ((allow[path.relative(root, p).split(path.sep).join('/')] ?? []).includes(i)) return
        if (re.test(src)) errors.push(`${path.relative(root, p)}: ${msg}`)
      })
    }
  }
}
walk(root)
if (errors.length) {
  console.error('写真の取り扱いチェック: NG')
  for (const e of errors) console.error(' - ' + e)
  process.exit(1)
}
console.log('写真の取り扱いチェック: OK')
