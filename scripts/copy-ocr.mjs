// 文字読み取り部品（tesseract.js）と日本語の文字データを public/ocr/ にコピーする。
// 外部の配信サイトから読み込まず、アプリと同じ公開場所から使うため。
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const nm = path.join(root, 'node_modules')
const out = path.join(root, 'public', 'ocr')
const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js/dist/worker.min.js.LICENSE.txt', 'worker.min.js.LICENSE.txt'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'core/tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'core/tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['tesseract.js-core/LICENSE', 'LICENSE-tesseract.js-core.txt'],
  ['tesseract.js/LICENSE.md', 'LICENSE-tesseract.js.txt'],
  ['@tesseract.js-data/jpn/4.0.0_best_int/jpn.traineddata.gz', 'lang/jpn.traineddata.gz'],
]
for (const [from, to] of files) {
  const src = path.join(nm, from)
  if (!fs.existsSync(src)) throw new Error(`見つかりません: ${from}`)
  const dst = path.join(out, to)
  fs.mkdirSync(path.dirname(dst), { recursive: true })
  fs.copyFileSync(src, dst)
}
console.log('文字読み取り部品をコピーしました: public/ocr/')
