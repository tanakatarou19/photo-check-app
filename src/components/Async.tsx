import type { ReactNode } from 'react'

type Props<T> = {
  state:
    | { status: 'loading' }
    | { status: 'error'; error: string }
    | { status: 'ready'; data: T }
  children: (data: T) => ReactNode
}

export function Async<T>({ state, children }: Props<T>) {
  if (state.status === 'loading') return <p className="muted">読み込み中…</p>
  if (state.status === 'error')
    return (
      <p className="error" role="alert">
        データを読み込めませんでした：{state.error}
      </p>
    )
  return <>{children(state.data)}</>
}
