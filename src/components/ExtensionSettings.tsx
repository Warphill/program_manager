import { useState } from 'react'
import type { AppState } from '../types'
import type { Action } from '../store'
import { extensionsOf, normalizeFolioUrl } from '../extensions'
import { Toggle } from './controls'

/** 設定 › 擴充分頁 › Folio: each person turns the tab on for themselves and points it at their own Folio. */
export function FolioSettings({ state, dispatch }: { state: AppState; dispatch: (a: Action) => void }) {
  const folio = extensionsOf(state.extensions).folio
  const [draft, setDraft] = useState(folio.url)
  const [note, setNote] = useState('')
  const save = () => {
    if (!draft.trim()) {
      dispatch({ type: 'setExtension', kind: 'folio', patch: { url: '' } })
      setNote('')
      return
    }
    const url = normalizeFolioUrl(draft)
    if (!url) {
      setNote('網址要是 https:// 開頭，例如 https://folio.你的名字.workers.dev')
      return
    }
    setDraft(url)
    setNote('')
    dispatch({ type: 'setExtension', kind: 'folio', patch: { url } })
  }
  return (
    <section>
      <Toggle label="在上方顯示 Folio 分頁" checked={folio.enabled} onChange={(enabled) => dispatch({ type: 'setExtension', kind: 'folio', patch: { enabled } })} />
      <form
        className="icloud-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <input
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="你的 Folio 網址，例如 https://folio.amy.workers.dev"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
        />
        <button className="btn primary" disabled={draft.trim() === folio.url}>
          儲存網址
        </button>
      </form>
      {note && <p className="error-text">{note}</p>}
      {folio.enabled && !folio.url && <p className="muted small">填好網址後，上方就會出現 Folio 按鈕。</p>}
      <p className="muted small">
        打開後，上方會多一個「Folio」按鈕，按了就在 Mothership 裡面直接使用你自己的 Folio 筆記；再按一次回到剛剛的看板。這個設定只影響你自己，會跟著你的帳號同步到其他裝置。
      </p>
      <p className="muted small">
        Folio 的資料和同步密碼還是存在 Folio 那邊，Mothership 看不到。iPad、iPhone 的 Safari 會把嵌在分頁裡的網站和直接打開的分開記，所以第一次可能要在分頁裡再輸入一次同步密碼。用起來不順的話（例如 Apple Pencil），按分頁右上角的「在新視窗開啟」。
      </p>
    </section>
  )
}
