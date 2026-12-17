import { useEffect, useState } from 'react'

// 第0段階：環境確認用ページ（アプリ機能はまだ実装しない）
type Check = { label: string; ok: boolean; detail?: string }

function useEnvironmentChecks(): Check[] {
  const swSupported = 'serviceWorker' in navigator
  const [swState, setSwState] = useState(swSupported ? '確認中' : '非対応')

  useEffect(() => {
    if (!swSupported) return
    navigator.serviceWorker.getRegistration().then((reg) => {
      setSwState(reg ? '登録済み' : '未登録（開発サーバーでは正常）')
    })
  }, [swSupported])

  const standalone = window.matchMedia('(display-mode: standalone)').matches

  return [
    {
      label: 'HTTPS等の安全な接続',
      ok: window.isSecureContext,
      detail: window.isSecureContext
        ? 'PWA・Service Worker・SHA-256計算が使えます'
        : 'http接続のため、PWA等は使えません',
    },
    { label: 'Service Worker', ok: swState === '登録済み', detail: swState },
    {
      label: 'SHA-256計算（Web Crypto）',
      ok: !!globalThis.crypto?.subtle,
    },
    { label: 'IndexedDB', ok: 'indexedDB' in window },
    {
      label: 'ホーム画面から起動',
      ok: standalone,
      detail: standalone ? 'PWAとして起動中' : 'ブラウザで表示中',
    },
  ]
}

export default function App() {
  const checks = useEnvironmentChecks()
  return (
    <main>
      <h1>写真確認支援アプリ</h1>
      <p className="note">第0段階：環境確認ページ（機能は未実装）</p>
      <ul className="checks">
        {checks.map((c) => (
          <li key={c.label}>
            <span className={c.ok ? 'ok' : 'ng'}>{c.ok ? '○' : '×'}</span>
            <span>
              {c.label}
              {c.detail && <small>{c.detail}</small>}
            </span>
          </li>
        ))}
      </ul>
      <p className="ua">
        接続先：{location.origin}
        <br />
        {navigator.userAgent}
      </p>
    </main>
  )
}
