// ビルド後の Service Worker が、アプリ資材以外をキャッシュしないことを確認する。
// 使い方: npm run build && node scripts/check-sw-cache.mjs
import fs from 'node:fs'
import path from 'node:path'

const dist = path.resolve(import.meta.dirname, '..', 'dist')
const sw = fs.readFileSync(path.join(dist, 'sw.js'), 'utf-8')

const urls = [...sw.matchAll(/\{url:"([^"]+)",revision:/g)].map((m) => m[1])
const allowed = [
  /^index\.html$/,
  /^registerSW\.js$/,
  /^manifest\.webmanifest$/,
  /^favicon\.svg$/,
  /^apple-touch-icon\.png$/,
  /^pwa-(maskable-)?\d+x\d+\.png$/,
  /^assets\/[\w.-]+\.(js|css)$/,
]
const errors = []
if (urls.length === 0) errors.push('プリキャッシュ一覧が見つかりません')
for (const u of urls) if (!allowed.some((re) => re.test(u))) errors.push(`想定外のキャッシュ対象: ${u}`)

// 実行時キャッシュ（registerRoute）はナビゲーション用の1件だけを許可する
const routes = sw.match(/registerRoute\(/g)?.length ?? 0
if (routes > 1) errors.push(`実行時キャッシュの設定が ${routes} 件あります（許可は1件）`)
if (/NavigationRoute/.test(sw) === false) errors.push('ナビゲーション用の設定が見つかりません')
for (const word of ['CacheFirst', 'StaleWhileRevalidate', 'NetworkFirst', 'image'])
  if (new RegExp(`\\b${word}\\b`).test(sw)) errors.push(`実行時キャッシュの戦略が含まれています: ${word}`)

if (errors.length) {
  console.error('Service Worker のキャッシュ確認: NG')
  for (const e of errors) console.error(' - ' + e)
  process.exit(1)
}
console.log(`Service Worker のキャッシュ確認: OK（アプリ資材 ${urls.length} 件のみ）`)
