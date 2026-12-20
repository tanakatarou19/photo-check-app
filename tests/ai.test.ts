import { describe, expect, it } from 'vitest'
import { summarize, toTsv, type LabRow } from '../src/ai/lab'
import { MODELS } from '../src/ai/models'
import { cropPlan, toTensorData } from '../src/ai/preprocess'
import { parseHash, href } from '../src/router'

describe('AI判定の前処理', () => {
  it('短い辺をそろえて中央を切り出す', () => {
    expect(cropPlan(4000, 3000, 440, 384)).toEqual({ w: 587, h: 440, left: 101, top: 28 })
    expect(cropPlan(1080, 1920, 256, 256)).toEqual({ w: 256, h: 455, left: 0, top: 99 })
  })
  it('画素を NCHW に並べ、必要なら ImageNet 正規化する', () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255])
    const raw = toTensorData(rgba, 2, false)
    expect(Array.from(raw)).toEqual([1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1])
    const norm = toTensorData(rgba, 2, true)
    expect(norm[0]).toBeCloseTo((1 - 0.485) / 0.229, 5)
    expect(norm[4]).toBeCloseTo((0 - 0.456) / 0.224, 5)
  })
  it('モデルの出力を確率に変換する', () => {
    expect(MODELS['detectra-v1'].toProbability(new Float32Array([0]))).toBeCloseTo(0.5)
    expect(MODELS['pe-tiny'].toProbability(new Float32Array([2, 0]))).toBeCloseTo(0.8808, 3)
  })
})

describe('AI判定の検証画面', () => {
  const rows: LabRow[] = [
    { no: 1, category: 'real', format: 'JPEG', width: 10, height: 10, meta: { digitalSource: 'none', c2pa: false, hints: [] }, scores: { 'detectra-v1': { probability: 0.1, ms: 5 }, 'pe-tiny': { probability: 0.7, ms: 1 } } },
    { no: 2, category: 'generated', format: 'PNG', width: 10, height: 10, meta: { digitalSource: 'generated', c2pa: true, hints: ['C2PA'] }, scores: { 'detectra-v1': { probability: 0.9, ms: 5 } } },
    { no: 3, category: 'edited', format: '', width: 0, height: 0, meta: null, scores: {}, error: '対応していない形式です' },
  ]
  it('区分ごとに可能性ありの件数を数える', () => {
    const s = summarize(rows, ['detectra-v1', 'pe-tiny'])
    expect(s.real['detectra-v1']).toEqual({ total: 1, flagged: 0 })
    expect(s.real['pe-tiny']).toEqual({ total: 1, flagged: 1 })
    expect(s.generated.meta).toEqual({ total: 1, flagged: 1 })
    expect(s.generated['pe-tiny']).toEqual({ total: 0, flagged: 0 })
    expect(s.edited.meta).toEqual({ total: 0, flagged: 0 })
  })
  it('コピー用の表にはファイル名を入れない', () => {
    const tsv = toTsv(rows, ['detectra-v1', 'pe-tiny'])
    expect(tsv.split('\n')).toHaveLength(4)
    expect(tsv).toContain('0.900\t可能性あり')
  })
  it('検証画面の URL', () => {
    expect(parseHash('#/ai-lab')).toEqual({ name: 'aiLab' })
    expect(href({ name: 'aiLab' })).toBe('#/ai-lab')
  })
})
