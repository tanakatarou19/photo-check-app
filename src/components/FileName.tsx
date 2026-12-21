import { shortenFileName } from '../format'

/** 長いファイル名は真ん中を省略して表示する（拡張子は残す）。長押し・ホバーで全体を表示 */
export function FileName({ name, max }: { name: string; max?: number }) {
  const short = shortenFileName(name, max)
  return (
    <span className="file-name" title={short === name ? undefined : name}>
      {short}
    </span>
  )
}
