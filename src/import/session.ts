import { detectFormat, FORMAT_LABEL, MAX_FILE_BYTES, SUPPORTED_FORMATS, type DetectedFormat } from './detect'
import { decodeHeic } from './heic'

// 取り込みセッション中だけ写真を一時保持する。
// - File と縮小プレビュー（ImageBitmap）はメモリ上だけに置き、IndexedDB 等には保存しない。
// - release() で参照を外し、ImageBitmap を close() する。

export type ItemStatus = 'waiting' | 'reading' | 'ok' | 'error'

export type ImportItem = {
  id: string
  fileName: string
  fileSize: number
  fileType: string
  format: DetectedFormat | null
  status: ItemStatus
  error?: string
}

export type ImportMeta = {
  groupNumber: string
  destinationName: string
  visitDate: string
}

export type CheckState = 'waiting' | 'running' | 'done' | 'error' | 'interrupted'

export type ImportState = {
  active: boolean
  items: ImportItem[]
  /** 保存後のセッションID（未保存なら null） */
  savedSessionId: string | null
  /** 基本検査の進み具合（解析結果IDごと） */
  checks: Record<string, CheckState>
}

/** 基本検査の実行関数（テストで差し替えられるようにする） */
export type CheckRunner = (
  analysisId: string,
  file: File,
  format: DetectedFormat,
) => Promise<{ gps: { latitude: number; longitude: number } | null }>

/** 画像デコード処理（テストで差し替えられるようにする） */
export type Decoder = (file: File, format: DetectedFormat) => Promise<{ preview: ImageBitmap | null }>

export const PREVIEW_WIDTH = 160

export const defaultDecoder: Decoder = async (file, format) => {
  const opts: ImageBitmapOptions = { resizeWidth: PREVIEW_WIDTH, resizeQuality: 'low' }
  if (format === 'heic') {
    // ブラウザが開ければそのまま使い、開けなければ libheif で変換する
    try {
      return { preview: await createImageBitmap(file, opts) }
    } catch {
      const data = await decodeHeic(file)
      return { preview: await createImageBitmap(data, opts) }
    }
  }
  // 縮小しながらデコードしてメモリ使用を抑える。開けなければ例外になる。
  return { preview: await createImageBitmap(file, opts) }
}

type Entry = { item: ImportItem; file: File | null; preview: ImageBitmap | null }

const fileKey = (f: File) => `${f.name}\u0000${f.size}\u0000${f.lastModified}`

export class ImportSessionStore {
  private entries: Entry[] = []
  private savedSessionId: string | null = null
  private itemByAnalysis = new Map<string, string>()
  private listeners = new Set<() => void>()
  private snapshot: ImportState = { active: false, items: [], savedSessionId: null, checks: {} }
  private checks: Record<string, CheckState> = {}
  /** 位置情報はセッション中だけメモリに置く（保存しない） */
  private gpsByAnalysis = new Map<string, { latitude: number; longitude: number }>()
  private queue: Promise<void> = Promise.resolve()
  private generation = 0
  private decoder: Decoder
  private seq = 0

  constructor(decoder: Decoder = defaultDecoder) {
    this.decoder = decoder
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getSnapshot = (): ImportState => this.snapshot

  private emit() {
    this.snapshot = {
      active: this.entries.length > 0 || this.savedSessionId !== null,
      items: this.entries.map((e) => e.item),
      savedSessionId: this.savedSessionId,
      checks: { ...this.checks },
    }
    for (const fn of this.listeners) fn()
  }

  private update(id: string, patch: Partial<ImportItem>) {
    const e = this.entries.find((x) => x.item.id === id)
    if (!e) return
    e.item = { ...e.item, ...patch }
    this.emit()
  }

  getPreview(id: string): ImageBitmap | null {
    return this.entries.find((e) => e.item.id === id)?.preview ?? null
  }

  /** 成功した写真の File（第3段階の検査で使う） */
  getFile(id: string): File | null {
    return this.entries.find((e) => e.item.id === id)?.file ?? null
  }

  /** 写真を追加し、1枚ずつ順番に読み込む */
  addFiles(files: Iterable<File>): void {
    const known = new Set(this.entries.filter((e) => e.file).map((e) => fileKey(e.file!)))
    const gen = this.generation
    for (const file of files) {
      const id = `item-${++this.seq}`
      const item: ImportItem = {
        id,
        fileName: file.name || '(名前なし)',
        fileSize: file.size,
        fileType: file.type,
        format: null,
        status: 'waiting',
      }
      if (known.has(fileKey(file))) {
        this.entries.push({ item: { ...item, status: 'error', error: '同じファイルがすでに選ばれています' }, file: null, preview: null })
        continue
      }
      known.add(fileKey(file))
      const entry: Entry = { item, file, preview: null }
      this.entries.push(entry)
      this.queue = this.queue.then(() => this.readOne(entry, gen))
    }
    this.emit()
  }

  /** 読み込みが全部終わるまで待つ（テスト・保存前に使う） */
  whenIdle(): Promise<void> {
    return this.queue
  }

  private async readOne(entry: Entry, gen: number): Promise<void> {
    if (gen !== this.generation || !this.entries.includes(entry) || !entry.file) return
    const { id } = entry.item
    this.update(id, { status: 'reading' })
    const file = entry.file
    try {
      if (file.size === 0) throw new ReadError('ファイルが空です')
      if (file.size > MAX_FILE_BYTES) throw new ReadError('ファイルが大きすぎます（50MBまで）')
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
      const format = detectFormat(head)
      this.update(id, { format })
      if (!SUPPORTED_FORMATS.includes(format))
        throw new ReadError('対応していない形式です（JPEG・PNG・WebP・HEIC に対応）')
      let preview: ImageBitmap | null
      try {
        preview = (await this.decoder(file, format)).preview
      } catch {
        throw new ReadError(
          format === 'heic'
            ? 'HEIC/HEIF として開けません。ファイルが壊れている可能性があります'
            : `${FORMAT_LABEL[format]} として開けません。ファイルが壊れている可能性があります`,
        )
      }
      // 読み込み中にキャンセル・削除された場合は、すぐ解放する
      if (gen !== this.generation || !this.entries.includes(entry)) {
        preview?.close()
        return
      }
      entry.preview = preview
      this.update(id, { status: 'ok', error: undefined })
    } catch (e) {
      if (gen !== this.generation || !this.entries.includes(entry)) return
      entry.file = null // 失敗した写真は保持しない
      this.update(id, {
        status: 'error',
        error: e instanceof ReadError ? e.message : '読み込み中にエラーが起きました',
      })
    }
  }

  /** 1件を一覧から外して解放する */
  remove(id: string): void {
    const i = this.entries.findIndex((e) => e.item.id === id)
    if (i < 0) return
    const [e] = this.entries.splice(i, 1)
    e.preview?.close()
    e.file = null
    e.preview = null
    this.emit()
  }

  /** 失敗した写真をまとめて外す */
  removeFailed(): void {
    for (const e of this.entries.filter((x) => x.item.status === 'error')) this.remove(e.item.id)
  }

  /** 保存後：成功した写真だけを残し、解析結果IDと結び付ける */
  markSaved(sessionId: string, analysisIdByItem: Map<string, string>): void {
    for (const e of this.entries.filter((x) => !analysisIdByItem.has(x.item.id))) this.remove(e.item.id)
    this.savedSessionId = sessionId
    this.itemByAnalysis = new Map([...analysisIdByItem].map(([item, analysis]) => [analysis, item]))
    this.emit()
  }

  getGps(analysisId: string): { latitude: number; longitude: number } | null {
    return this.gpsByAnalysis.get(analysisId) ?? null
  }

  /** 保存済みの写真に基本検査を1枚ずつ実行する。セッション終了で中断する */
  async runChecks(runner: CheckRunner): Promise<void> {
    const gen = this.generation
    const targets = [...this.itemByAnalysis].map(([analysisId, itemId]) => ({ analysisId, itemId }))
    for (const t of targets) this.checks[t.analysisId] = 'waiting'
    this.emit()
    for (const t of targets) {
      if (gen !== this.generation) return
      const entry = this.entries.find((e) => e.item.id === t.itemId)
      if (!entry?.file || !entry.item.format) {
        this.checks[t.analysisId] = 'error'
        this.emit()
        continue
      }
      this.checks[t.analysisId] = 'running'
      this.emit()
      try {
        const { gps } = await runner(t.analysisId, entry.file, entry.item.format)
        if (gen !== this.generation) return
        if (gps) this.gpsByAnalysis.set(t.analysisId, gps)
        this.checks[t.analysisId] = 'done'
      } catch {
        if (gen !== this.generation) return
        this.checks[t.analysisId] = 'error'
      }
      this.emit()
    }
  }

  /** 検査が終わる前にセッションを終えたとき、未完了の写真ID */
  pendingChecks(): string[] {
    return Object.entries(this.checks)
      .filter(([, s]) => s === 'waiting' || s === 'running')
      .map(([id]) => id)
  }

  /** 保存済みの写真の File（詳細検査で使う）。セッション終了後は null */
  getFileByAnalysis(analysisId: string): File | null {
    const itemId = this.itemByAnalysis.get(analysisId)
    return itemId ? this.getFile(itemId) : null
  }

  getPreviewByAnalysis(analysisId: string): ImageBitmap | null {
    const itemId = this.itemByAnalysis.get(analysisId)
    return itemId ? this.getPreview(itemId) : null
  }

  /** セッションを終了し、一時データをすべて解放する */
  /** 検査途中でセッションを終えたときに呼ばれる（未完了の解析結果ID） */
  onInterrupted: ((analysisIds: string[]) => void) | null = null

  release(): void {
    const pending = this.pendingChecks()
    if (pending.length) this.onInterrupted?.(pending)
    this.generation++
    for (const e of this.entries) {
      e.preview?.close()
      e.preview = null
      e.file = null
    }
    this.entries = []
    this.savedSessionId = null
    this.itemByAnalysis = new Map()
    this.checks = {}
    this.gpsByAnalysis.clear()
    this.queue = Promise.resolve()
    this.emit()
  }

  /** テスト用：保持している File・プレビューの数 */
  heldCounts(): { files: number; previews: number } {
    return {
      files: this.entries.filter((e) => e.file).length,
      previews: this.entries.filter((e) => e.preview).length,
    }
  }
}

class ReadError extends Error {}

/** アプリ全体で1つだけの取り込みセッション */
export const importSession = new ImportSessionStore()
