import { VisitLab } from './screens/VisitLab'
import { History } from './screens/History'
import { Home } from './screens/Home'
import { NewImport } from './screens/NewImport'
import { PhotoDetail } from './screens/PhotoDetail'
import { SessionDetail, Sessions } from './screens/Sessions'
import { Settings } from './screens/Settings'
import { useEffect } from 'react'
import { importSession } from './import/session'
import { href, useRoute, type Route } from './router'

const NAV: { route: Exclude<Route, { name: 'notFound' }>; label: string; match: Route['name'][] }[] = [
  { route: { name: 'home' }, label: 'ホーム', match: ['home'] },
  { route: { name: 'import' }, label: '取り込み', match: ['import'] },
  { route: { name: 'sessions' }, label: '一覧', match: ['sessions', 'session', 'photo'] },
  { route: { name: 'history' }, label: '履歴', match: ['history'] },
  { route: { name: 'settings' }, label: '設定', match: ['settings', 'visitLab'] },
]

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <Home />
    case 'import':
      return <NewImport />
    case 'sessions':
      return <Sessions />
    case 'session':
      return <SessionDetail key={route.sessionId} sessionId={route.sessionId} />
    case 'photo':
      return <PhotoDetail key={route.analysisId} analysisId={route.analysisId} />
    case 'history':
      return <History />
    case 'settings':
      return <Settings />
    case 'visitLab':
      return <VisitLab />
    case 'notFound':
      return (
        <section>
          <h1>ページが見つかりません</h1>
          <a href={href({ name: 'home' })}>ホームへ戻る</a>
        </section>
      )
  }
}

export default function App() {
  const route = useRoute()

  // 取り込み中の写真は、取り込み画面・その結果画面・写真詳細の間だけ保持する。
  // それ以外の画面へ移ったら一時データを解放する。
  useEffect(() => {
    const { savedSessionId } = importSession.getSnapshot()
    const keep =
      route.name === 'import' ||
      route.name === 'photo' ||
      (route.name === 'session' && route.sessionId === savedSessionId)
    if (!keep) importSession.release()
  }, [route])

  return (
    <div className="app">
      <header className="header">写真確認支援アプリ</header>
      <main className="main">
        <Screen route={route} />
      </main>
      <nav className="nav" aria-label="メインメニュー">
        {NAV.map((n) => {
          const active = n.match.includes(route.name)
          return (
            <a
              key={n.label}
              href={href(n.route)}
              className={active ? 'nav-item active' : 'nav-item'}
              aria-current={active ? 'page' : undefined}
            >
              {n.label}
            </a>
          )
        })}
      </nav>
    </div>
  )
}
