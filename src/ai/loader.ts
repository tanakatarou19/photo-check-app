// 判定モデルを読み込んで端末内で実行する。
// モデルファイルはアプリと同じ場所（同一オリジン）から取得するだけで、写真や特徴値は送らない。
import type { InferenceSession } from 'onnxruntime-web'
import { MODELS, type ModelId } from './models'

export type Backend = 'webgpu' | 'wasm'

export type LoadedModel = {
  id: ModelId
  backend: Backend
  loadMs: number
  run: (input: Float32Array) => Promise<{ probability: number; ms: number }>
  release: () => Promise<void>
}

export const webgpuAvailable = () => typeof navigator !== 'undefined' && 'gpu' in navigator

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf))
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** アプリ内のモデルファイルの URL（外部の URL は作らない） */
export function modelUrl(id: ModelId): string {
  return new URL(import.meta.env.BASE_URL + MODELS[id].file, location.origin).href
}

async function fetchModel(id: ModelId): Promise<ArrayBuffer> {
  const url = modelUrl(id)
  if (new URL(url).origin !== location.origin) throw new Error('モデルはアプリと同じ場所からのみ読み込みます')
  // GET で取得するだけ。送るデータはない
  const res = await fetch(url, { method: 'GET', credentials: 'omit' })
  if (!res.ok) throw new Error(`モデルを取得できません（${res.status}）`)
  const buf = await res.arrayBuffer()
  if ((await sha256Hex(buf)) !== MODELS[id].sha256) throw new Error('モデルファイルが想定と異なります')
  return buf
}

export async function loadModel(id: ModelId, backend: Backend): Promise<LoadedModel> {
  const spec = MODELS[id]
  const t0 = performance.now()
  const ort = await import('onnxruntime-web/webgpu')
  // GitHub Pages では複数スレッドが使えないため 1 スレッドで動かす
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false
  const bytes = new Uint8Array(await fetchModel(id))
  const session: InferenceSession = await ort.InferenceSession.create(bytes, {
    executionProviders: [backend],
    graphOptimizationLevel: 'all',
  })
  const loadMs = performance.now() - t0
  const dims = [1, 3, spec.crop, spec.crop]
  return {
    id,
    backend,
    loadMs,
    run: async (input) => {
      const t = performance.now()
      const tensor = new ort.Tensor('float32', input, dims)
      try {
        const out = await session.run({ [spec.inputName]: tensor })
        const first = out[session.outputNames[0]]
        try {
          const data = (await first.getData()) as Float32Array
          return { probability: spec.toProbability(data), ms: performance.now() - t }
        } finally {
          first.dispose()
        }
      } finally {
        tensor.dispose()
      }
    },
    release: () => session.release(),
  }
}
