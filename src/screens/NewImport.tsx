import { errorMessage } from '../errors'
import { useEffect, useId, useRef, useState } from 'react'
import { defaultCheckRunner } from '../checks/run'
import { Thumb } from '../components/Thumb'
import { FileName } from '../components/FileName'
import { formatBytes } from '../format'
import { FORMAT_LABEL } from '../import/detect'
import { loadSuggestions, saveImport, validateMeta } from '../import/save'
import { importSession, type ImportItem } from '../import/session'
import { useImportSession } from '../import/useImportSession'
import { href } from '../router'
import { useAsync } from '../useAsync'

const STATUS_LABEL: Record<ImportItem['status'], string> = {
  waiting: '待機中',
  reading: '読み込み中',
  ok: '読み込み済み',
  error: '失敗',
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function NewImport() {
  const state = useImportSession()
  const { state: sugg } = useAsync(loadSuggestions)
  const [groupNumber, setGroupNumber] = useState('')
  const [destinationName, setDestinationName] = useState('')
  const [visitDate, setVisitDate] = useState(today)
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const docRef = useRef<HTMLInputElement>(null)
  const groupListId = useId()
  const destListId = useId()

  const items = state.items
  const okCount = items.filter((i) => i.status === 'ok').length
  const errorCount = items.filter((i) => i.status === 'error').length
  const busy = items.some((i) => i.status === 'waiting' || i.status === 'reading')
  const unsaved = items.length > 0 && !state.savedSessionId

  // 保存前に再読み込み・タブを閉じようとしたら確認する
  useEffect(() => {
    if (!unsaved) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [unsaved])

  // 前回保存した取り込みが残っていれば、新しい取り込みの前に解放する
  useEffect(() => {
    if (importSession.getSnapshot().savedSessionId) importSession.release()
  }, [])

  const destinations =
    sugg.status === 'ready'
      ? (sugg.data.destinationsByGroup.get(groupNumber.normalize('NFKC').trim()) ?? [])
      : []

  const onSave = async () => {
    const meta = { groupNumber, destinationName, visitDate }
    const v = validateMeta(meta)
    if (okCount === 0) v.push('読み込めた写真がありません')
    setErrors(v)
    if (v.length) return
    setSaving(true)
    try {
      await importSession.whenIdle()
      const { sessionId, analysisIdByItem } = await saveImport(meta, importSession.getSnapshot().items)
      importSession.markSaved(sessionId, analysisIdByItem)
      // 取り込み後に基本検査を自動で実行する（完了を待たずに結果画面へ移る）
      void importSession.runChecks(defaultCheckRunner)
      location.hash = href({ name: 'session', sessionId })
    } catch (e) {
      setErrors([`保存できませんでした：${errorMessage(e)}`])
    } finally {
      setSaving(false)
    }
  }

  const onCancel = () => {
    importSession.release()
    setErrors([])
  }

  return (
    <section>
      <h1>新しい取り込み</h1>
      <p className="muted small">
        1グループ・1訪問先・1訪問日ずつ取り込みます。写真は取り込みセッションの間だけメモリ上で扱い、保存しません。終了後もダウンロードフォルダの元の写真は残るので、確認が終わったら別途削除してください。
      </p>

      <form className="form" onSubmit={(e) => e.preventDefault()}>
        <label>
          グループ番号
          <input
            value={groupNumber}
            onChange={(e) => setGroupNumber(e.target.value)}
            list={groupListId}
            placeholder="例：1、A-3"
            autoComplete="off"
            maxLength={20}
          />
          <datalist id={groupListId}>
            {sugg.status === 'ready' && sugg.data.groupNumbers.map((g) => <option key={g} value={g} />)}
          </datalist>
        </label>
        <label>
          訪問先
          <input
            value={destinationName}
            onChange={(e) => setDestinationName(e.target.value)}
            list={destListId}
            placeholder="訪問先の名前"
            autoComplete="off"
            maxLength={100}
          />
          <datalist id={destListId}>
            {destinations.map((d) => <option key={d} value={d} />)}
          </datalist>
        </label>
        <label>
          訪問日
          <input type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} />
        </label>

        <div className="picker">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) importSession.addFiles(e.target.files)
              e.target.value = '' // 同じファイルを選び直せるようにする
            }}
          />
          {/* accept を付けないと、Android ではファイルアプリ（ダウンロード等）から選べる */}
          <input
            ref={docRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) importSession.addFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <button type="button" className="button block" onClick={() => fileRef.current?.click()}>
            {items.length ? '写真を追加で選ぶ' : '写真を選ぶ（複数可）'}
          </button>
          <button type="button" className="button block secondary" onClick={() => docRef.current?.click()}>
            ファイルアプリから選ぶ
          </button>
          <p className="muted small">
            Android の写真選択画面では、位置情報が自動で取り除かれることがあります。位置情報を確認したいときは「ファイルアプリから選ぶ」を試してください。
          </p>
        </div>
      </form>

      {items.length > 0 && (
        <>
          <p className="summary" role="status">
            選択 {items.length} 枚：読み込み済み {okCount} 枚
            {errorCount > 0 && <span className="error">・失敗 {errorCount} 枚</span>}
            {busy && '・読み込み中…'}
          </p>
          <ul className="items">
            {items.map((i) => (
              <li key={i.id} className={`item ${i.status}`}>
                <Thumb bitmap={i.status === 'ok' ? importSession.getPreview(i.id) : null} label={i.fileName} />
                <div className="item-body">
                  <strong><FileName name={i.fileName} max={28} /></strong>
                  <span className="muted small">
                    {formatBytes(i.fileSize)}
                    {i.format && `・${FORMAT_LABEL[i.format]}`}・{STATUS_LABEL[i.status]}
                  </span>
                  {i.error && <span className="error small">{i.error}</span>}
                </div>
                <button
                  type="button"
                  className="button small-btn"
                  aria-label={`${i.fileName} を外す`}
                  onClick={() => importSession.remove(i.id)}
                >
                  外す
                </button>
              </li>
            ))}
          </ul>
          {errorCount > 0 && (
            <button type="button" className="button" onClick={() => importSession.removeFailed()}>
              失敗した写真を一覧から外す
            </button>
          )}
        </>
      )}

      {errors.length > 0 && (
        <ul className="error" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div className="row">
        <button
          type="button"
          className="button primary"
          disabled={saving || busy || okCount === 0}
          onClick={onSave}
        >
          {saving ? '保存中…' : `取り込みを確定（${okCount} 枚）`}
        </button>
        <button type="button" className="button" disabled={saving || items.length === 0} onClick={onCancel}>
          キャンセル
        </button>
      </div>
      {unsaved && (
        <p className="muted small">確定せずに他の画面へ移ると、選んだ写真は破棄されます。</p>
      )}
    </section>
  )
}
