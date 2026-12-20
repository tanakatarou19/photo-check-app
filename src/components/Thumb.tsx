import { useEffect, useRef } from 'react'

/** メモリ上の縮小プレビューを canvas に描く（URLやファイルを作らない） */
export function Thumb({ bitmap, label }: { bitmap: ImageBitmap | null; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    if (!bitmap || bitmap.width === 0) {
      c.width = 1
      c.height = 1
      return
    }
    c.width = bitmap.width
    c.height = bitmap.height
    c.getContext('2d')?.drawImage(bitmap, 0, 0)
    return () => {
      // 画面から外れたら描画内容も消す
      c.getContext('2d')?.clearRect(0, 0, c.width, c.height)
      c.width = 1
      c.height = 1
    }
  }, [bitmap])
  return <canvas ref={ref} className="thumb" role="img" aria-label={label} />
}
