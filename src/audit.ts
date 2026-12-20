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
      ok: found.length === 0,
      detail: found.length ? found.slice(0, 5).join('、') : `${records} 件の記録を確認。写真の本体・プレビューはありません`,
    })
    if (others.length)
      items.push({
        area: 'IndexedDB（同じドメインの別アプリ）',
        ok: true,
        detail: `${others.length} 件。このアプリのものではないため対象外です`,
      })
  } catch (e) {
    items.push({ area: 'IndexedDB（解析結果）', ok: false, detail: `確認できませんでした：${String(e)}` })
  }

  // Service Worker のキャッシュ。GitHub Pages では同じアカウントの別アプリと
  // 保存場所（オリジン）を共有するため、このアプリの範囲（scope）のキャッシュだけを調べる
  try {
    if (!('caches' in window)) {
      items.push({ area: 'キャッシュ', ok: true, detail: 'この接続ではキャッシュを使っていません' })
    } else {
      const base = import.meta.env.BASE_URL
      const scope = new URL(base, location.origin).href
      const bad: string[] = []
      const otherCaches: string[] = []
      let n = 0
      for (const name of await caches.keys()) {
        if (!name.includes(scope)) {
          otherCaches.push(name)
          continue
        }
        const cache = await caches.open(name)
        for (const req of await cache.keys()) {
          n++
          const u = new URL(req.url)
          if (u.origin !== location.origin || !isAppAsset(u.pathname, base)) bad.push(u.pathname)
        }
      }
      items.push({
        area: 'キャッシュ（このアプリ）',
        ok: bad.length === 0,
        detail: bad.length ? `アプリ資材以外：${bad.slice(0, 5).join('、')}` : `${n} 件、すべてアプリ資材です`,
      })
      if (otherCaches.length)
        items.push({
          area: 'キャッシュ（同じドメインの別アプリ）',
          ok: true,
          detail: `${otherCaches.length} 件。このアプリのものではないため対象外です`,
        })
    }
  } catch (e) {
    items.push({ area: 'キャッシュ（このアプリ）', ok: false, detail: `確認できませんでした：${String(e)}` })
  }

  // localStorage / sessionStorage：このアプリは使わない。同じドメインの別アプリのデータは対象外として件数だけ示す
  const sizeOf = (st: Storage) => {
    let bytes = 0
    for (let i = 0; i < st.length; i++) bytes += (st.key(i)?.length ?? 0) + (st.getItem(st.key(i) ?? '')?.length ?? 0)
    return bytes
  }
  const lsCount = localStorage.length + sessionStorage.length
  items.push({
    area: 'localStorage・sessionStorage',
    ok: true,
    detail:
      lsCount === 0
        ? '0 件（このアプリは使いません）'
        : `${lsCount} 件（約 ${Math.round((sizeOf(localStorage) + sizeOf(sessionStorage)) / 1024)} KB）。このアプリは使わないため、同じドメインの別アプリのデータです`,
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
