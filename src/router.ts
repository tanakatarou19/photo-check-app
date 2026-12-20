import { useEffect, useState } from 'react'

// URL の # 以降で画面を切り替える（GitHub Pages で再読み込みしても 404 にならない）
export type Route =
  | { name: 'home' }
  | { name: 'import' }
  | { name: 'sessions' }
  | { name: 'session'; sessionId: string }
  | { name: 'photo'; analysisId: string }
  | { name: 'history' }
  | { name: 'settings' }
  | { name: 'visitLab' }
  | { name: 'notFound' }

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  if (parts.length === 0) return { name: 'home' }
  const [first, second, ...rest] = parts
  if (rest.length > 0) return { name: 'notFound' }
  switch (first) {
    case 'import':
      return second ? { name: 'notFound' } : { name: 'import' }
    case 'sessions':
      return second ? { name: 'session', sessionId: second } : { name: 'sessions' }
    case 'photos':
      return second ? { name: 'photo', analysisId: second } : { name: 'notFound' }
    case 'history':
      return second ? { name: 'notFound' } : { name: 'history' }
    case 'settings':
      return second ? { name: 'notFound' } : { name: 'settings' }
    case 'visit-lab':
      return second ? { name: 'notFound' } : { name: 'visitLab' }
    default:
      return { name: 'notFound' }
  }
}

export function href(route: Exclude<Route, { name: 'notFound' }>): string {
  switch (route.name) {
    case 'home':
      return '#/'
    case 'session':
      return `#/sessions/${encodeURIComponent(route.sessionId)}`
    case 'photo':
      return `#/photos/${encodeURIComponent(route.analysisId)}`
    case 'visitLab':
      return '#/visit-lab'
    default:
      return `#/${route.name}`
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash))
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
