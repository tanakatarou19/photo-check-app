import { useState } from 'react'

// 第1段階は画面の仮入力のみ。保存と写真の選択は第2段階で実装する。
export function NewImport() {
  const [groupNumber, setGroupNumber] = useState('')
  const [destination, setDestination] = useState('')
  const [visitDate, setVisitDate] = useState('')

  return (
    <section>
      <h1>新しい取り込み</h1>
      <p className="notice">
        この画面は仮の入力欄です。保存と写真の選択は次の段階で使えるようになります。
      </p>
      <form className="form" onSubmit={(e) => e.preventDefault()}>
        <label>
          グループ番号
          <input
            inputMode="numeric"
            value={groupNumber}
            onChange={(e) => setGroupNumber(e.target.value)}
            placeholder="例：1"
          />
        </label>
        <label>
          訪問先
          <input
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="訪問先の名前"
          />
        </label>
        <label>
          訪問日
          <input
            type="date"
            value={visitDate}
            onChange={(e) => setVisitDate(e.target.value)}
          />
        </label>
        <fieldset disabled className="placeholder">
          <legend>写真の選択</legend>
          <p className="muted">次の段階で実装します</p>
        </fieldset>
        <div className="row">
          <button type="submit" className="button primary" disabled>
            取り込み開始
          </button>
          <button
            type="button"
            className="button"
            onClick={() => {
              setGroupNumber('')
              setDestination('')
              setVisitDate('')
            }}
          >
            クリア
          </button>
        </div>
      </form>
    </section>
  )
}
