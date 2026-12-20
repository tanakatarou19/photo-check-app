import { useEffect, useRef } from 'react'

type Props = {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** 重要な操作の確認画面（ブラウザ標準の confirm は使わない） */
export function ConfirmDialog(p: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (p.open && !d.open) d.showModal()
    if (!p.open && d.open) d.close()
  }, [p.open])
  return (
    <dialog ref={ref} className="dialog" onCancel={p.onCancel}>
      <h2>{p.title}</h2>
      <p>{p.message}</p>
      <div className="row end">
        <button className="button" onClick={p.onCancel}>
          キャンセル
        </button>
        <button className={p.danger ? 'button danger' : 'button primary'} onClick={p.onConfirm}>
          {p.confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
