import { DB_NAME, getDB, STORE_NAMES } from './db/db'

// 保存領域の監査：アプリが使える永続領域に、写真の本体・プレビュー等が残っていないかを調べる。
// ブラウザや OS の内部（メモリ、一時ファイル、HTTP キャッシュの内部）までは調べられない。

export type AuditItem = { area: string; ok: boolean; detail: string }

/** 写真らしいデータ（Blob・バイナリ・data/blob URL・巨大な文字列）を数える */
export function findBinaryLike(value: unknown, path = '', out: string[] = []): string[] {
  if (value instanceof Blob) out.push(`${path}: Blob/File`)
  else if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) out.push(`${path}: バイナリ`)
  else if (typeof value === 'string') {
    if (/^(data:|blob:)/i.test(value)) out.push(`${path}: データURL`)
    else if (value.length > 10_000) out.push(`${path}: 長い文字列（${value.length}文字）`)
  } else if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) findBinaryLike(v, path ? `${path}.${k}` : k, out)
  return out
}

/** Service Worker のキャッシュに入ってよいもの（アプリ資材） */
export function isAppAsset(pathname: string, base = '/'): boolean {
  const p = pathname.startsWith(base) ? pathname.slice(base.length) : pathname.replace(/^\//, '')
  return (
    p === '' ||
    /^(index\.html|registerSW\.js|manifest\.webmanifest|favicon\.svg|apple-touch-icon\.png)$/.test(p) ||
    /^pwa-(maskable-)?\d+x\d+\.png$/.test(p) ||
    /^assets\/[\w.-]+\.(js|css)$/.test(p)
  )
}

export async function auditStorage(): Promise<AuditItem[]> {
  const items: AuditItem[] = []

  // IndexedDB
  try {
    const db = await getDB()
    const found: string[] = []
    let records = 0
    for (const s of STORE_NAMES) {
      const all = await db.getAll(s)
      records += all.length
      all.forEach((v, i) => findBinaryLike(v, `${s}[${i}]`, found))
    }
    const others = (await indexedDB.databases?.())?.map((d) => d.name).filter((n) => n && n !== DB_NAME && !n.startsWith('workbox')) ?? []
    items.push({
      area: 'IndexedDB（解析結果）',
      ok: found.length === 0 && others.length === 0,
      detail:
        found.length || others.length
          ? [...found.slice(0, 5), ...others.map((n) => `想定外のDB: ${n}`)].join('、')
          : `${records} 件の記録を確認。写真の本体・プレビューはありません`,
    })
  } catch (e) {
    items.push({ area: 'IndexedDB（解析結果）', ok: false, detail: `確認できませんでした：${String(e)}` })
  }

  // Service Worker のキャッシュ
  try {
    if (!('caches' in window)) {
      items.push({ area: 'キャッシュ', ok: true, detail: 'この接続ではキャッシュを使っていません' })
    } else {
      const base = import.meta.env.BASE_URL
      const bad: string[] = []
      let n = 0
      for (const name of await caches.keys()) {
        const cache = await caches.open(name)
        for (const req of await cache.keys()) {
          n++
          const u = new URL(req.url)
          if (u.origin !== location.origin || !isAppAsset(u.pathname, base)) bad.push(u.pathname)
        }
      }
      items.push({
        area: 'キャッシュ（Service Worker）',
        ok: bad.length === 0,
        detail: bad.length ? `アプリ資材以外：${bad.slice(0, 5).join('、')}` : `${n} 件、すべてアプリ資材です`,
      })
    }
  } catch (e) {
    items.push({ area: 'キャッシュ（Service Worker）', ok: false, detail: `確認できませんでした：${String(e)}` })
  }

  // localStorage / sessionStorage
  const storageInfo = (s: Storage) => `${s.length} 件`
  items.push({
    area: 'localStorage・sessionStorage',
    ok: localStorage.length === 0 && sessionStorage.length === 0,
    detail: `localStorage ${storageInfo(localStorage)}・sessionStorage ${storageInfo(sessionStorage)}（このアプリは使いません）`,
  })

  // ファイル用の保存領域（OPFS）
  try {
    const root = await navigator.storage?.getDirectory?.()
    if (root) {
      const names: string[] = []
      for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name)
      items.push({
        area: 'ファイル保存領域（OPFS）',
        ok: names.length === 0,
        detail: names.length ? `ファイルあり：${names.slice(0, 5).join('、')}` : '空です（このアプリは使いません）',
      })
    }
  } catch {
    // 非対応の端末では省略
  }

  return items
}
