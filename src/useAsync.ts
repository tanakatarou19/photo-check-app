import { useCallback, useEffect, useEffectEvent, useState } from 'react'

type State<T> =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ready'; data: T }

/** IndexedDB 等の非同期読み込み。key が変わるか reload で読み直す */
export function useAsync<T>(load: () => Promise<T>, key = '') {
  const [state, setState] = useState<State<T>>({ status: 'loading' })
  const [tick, setTick] = useState(0)
  const runLoad = useEffectEvent(load)

  useEffect(() => {
    let alive = true
    runLoad().then(
      (data) => alive && setState({ status: 'ready', data }),
      (e: unknown) =>
        alive && setState({ status: 'error', error: e instanceof Error ? e.message : String(e) }),
    )
    return () => {
      alive = false
    }
  }, [key, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { state, reload }
}
