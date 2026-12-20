// HEIC/HEIF を端末内でデコードする（libheif-js, LGPL-3.0）。
// 約2MBあるため、HEIC が選ばれたときにだけ読み込む。写真は外部に送信しない。

type HeifImage = {
  get_width(): number
  get_height(): number
  display(
    target: { data: Uint8ClampedArray; width: number; height: number },
    cb: (out: { data: Uint8ClampedArray; width: number; height: number } | null) => void,
  ): void
  free?: () => void
}
type LibHeif = { HeifDecoder: new () => { decode(buf: Uint8Array): HeifImage[] } }

let libPromise: Promise<LibHeif> | null = null

function loadLib(): Promise<LibHeif> {
  libPromise ??= (async () => {
    const mod = (await import('libheif-js/libheif-wasm/libheif-bundle.mjs')) as {
      default: () => LibHeif | Promise<LibHeif>
    }
    const lib = (await mod.default()) as LibHeif & { ready?: Promise<unknown> }
    if (lib.ready) await lib.ready
    return lib
  })()
  libPromise.catch(() => {
    libPromise = null // 失敗したら次回やり直す
  })
  return libPromise
}

/** HEIC を RGBA の ImageData に変換する（1枚目の画像のみ） */
export async function decodeHeic(file: Blob): Promise<ImageData> {
  const lib = await loadLib()
  const buf = new Uint8Array(await file.arrayBuffer())
  const images = new lib.HeifDecoder().decode(buf)
  const image = images[0]
  if (!image) throw new Error('HEIC の中に画像がありません')
  try {
    const width = image.get_width()
    const height = image.get_height()
    const data = new Uint8ClampedArray(width * height * 4)
    await new Promise<void>((resolve, reject) => {
      image.display({ data, width, height }, (out) => (out ? resolve() : reject(new Error('HEIC の変換に失敗しました'))))
    })
    return new ImageData(data, width, height)
  } finally {
    for (const im of images) im.free?.()
  }
}
