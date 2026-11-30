import { useEffect, useState } from 'react'
import { Copy, Link2, RefreshCw } from 'lucide-react'
import type { AppState } from '../types'
import type { Action } from '../store'
import { extensionsOf, normalizeFolioUrl } from '../extensions'
import { ConfirmButton, Toggle } from './controls'
import { usesSupabase } from '../supabase'
import { loadCompanyKey, missingTable, pushTarget, rotateCompanyKey } from '../companyCalendar'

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

/** 設定 › 擴充分頁 › 公司行事曆: turn the tab on and set up the iPhone Shortcut that sends the calendar. */
export function CompanyCalendarSettings({ state, dispatch, userId }: { state: AppState; dispatch: (a: Action) => void; userId?: string }) {
  const on = extensionsOf(state.extensions).companyCalendar.enabled
  const [key, setKey] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing-sql' | 'error'>('loading')
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!userId || !usesSupabase()) return
    let alive = true
    loadCompanyKey(userId)
      .then((k) => alive && (setKey(k), setStatus('ready')))
      .catch((e: { message?: string }) => {
        if (!alive) return
        setStatus(missingTable(e) ? 'missing-sql' : 'error')
        setNote(e?.message ?? '')
      })
    return () => {
      alive = false
    }
  }, [userId])

  if (!userId || !usesSupabase())
    return (
      <section>
        <p className="muted small">公司行事曆分頁要用自架版（Supabase 登入）的 Mothership，claude.ai 版和沒有登入的版本不能用。</p>
      </section>
    )

  const create = async () => {
    try {
      setKey(await rotateCompanyKey(userId))
      setNote('')
    } catch (e) {
      setNote((e as { message?: string }).message ?? '建立失敗')
    }
  }
  const target = pushTarget()
  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setNote(`已複製${label}`)
    } catch {
      setNote('無法自動複製，請長按文字手動複製。')
    }
  }
  const field = (label: string, value: string) => (
    <div className="copy-field">
      <span className="muted small">{label}</span>
      <div className="row">
        <input className="mono" readOnly value={value} onFocus={(e) => e.target.select()} />
        <button className="btn small" onClick={() => void copy(label, value)} aria-label={`複製${label}`}>
          <Copy size={13} />
        </button>
      </div>
    </div>
  )

  return (
    <section>
      <Toggle label="在上方顯示公司行事曆分頁" checked={on} onChange={(enabled) => dispatch({ type: 'setExtension', kind: 'companyCalendar', patch: { enabled } })} />
      <p className="muted small">
        公司的 Exchange 在公司網路裡面，Mothership 的雲端連不進去。所以改由你的 iPhone（本來就看得到公司行事曆）用「捷徑」每天定時把接下來 3 週的行程送過來。這個分頁只顯示、不會寫回公司行事曆，也不會變成卡片。
      </p>
      <p className="muted small">送過來的只有標題、時間和地點，存在你自己的 Supabase。請先確認這樣符合公司的資料規定；不想送地點的話，捷徑裡不要加 location 那一項。</p>
      {status === 'loading' && <p className="muted small">讀取中…</p>}
      {status === 'missing-sql' && <p className="error-text">還差一步：到 Supabase 的 SQL Editor 執行 repo 裡的 supabase/company-calendar.sql，再重新打開這一頁。</p>}
      {status === 'error' && <p className="error-text">讀不到連接設定：{note}</p>}
      {status === 'ready' && !key && (
        <button className="btn primary" onClick={() => void create()}>
          <Link2 size={14} /> 產生連接碼
        </button>
      )}
      {status === 'ready' && key && (
        <>
          <p className="muted small">設定捷徑時要用到下面 4 樣東西，每一樣右邊都有複製鈕。建議在 iPhone 上打開這一頁，邊看邊設定。</p>
          {field('① 網址', target.url)}
          {field('② apikey', target.apikey)}
          {field('③ Authorization', `Bearer ${target.apikey}`)}
          {field('④ 連接碼', key)}
          <ConfirmButton className="btn small" confirmText="再按一次：舊的連接碼會失效" onConfirm={() => void create()}>
            <RefreshCw size={13} /> 換一組連接碼
          </ConfirmButton>
          {note && <p className="ok-text">{note}</p>}
          <h4>在 iPhone 設定捷徑（只要做一次）</h4>
          <p className="muted small">下面「」裡是動作名稱：在捷徑編輯畫面下方的搜尋欄打括號裡的關鍵字就找得到。iPhone 是英文介面的話，看後面的英文名稱。</p>
          <ol className="company-steps small">
            <li>
              打開「<b>捷徑</b>」App → 右上角「<b>＋</b>」新增捷徑 → 最上方把名稱改成「公司行事曆」。
            </li>
            <li>
              搜尋「行事曆」，加入「<b>尋找行事曆項目</b>」（Find Calendar Events）：
              <br />・按「加入篩選條件」，設成「<b>行事曆</b>」「是」→ 選你公司 Exchange 的那個行事曆。
              <br />・再按「加入篩選條件」，設成「<b>開始日期</b>」「在接下來」「<b>21 天</b>」。
              <br />・「限制」保持關閉。
            </li>
            <li>
              搜尋「重複」，加入「<b>重複每一個</b>」（Repeat with Each）。它會自動接在上一步後面，中間有一塊空的地方，第 4～6 步都放在這塊空的地方裡面。
            </li>
            <li>
              搜尋「格式化」，加入「<b>格式化日期</b>」（Format Date），放進重複裡面：
              <br />・點藍色的「日期」→ 選「<b>重複項目</b>」→ 再點一次它，選「<b>開始日期</b>」。
              <br />・按「顯示更多」：「日期格式」選 <b>ISO 8601</b>，「包含時間」打開。
            </li>
            <li>
              再加一個「<b>格式化日期</b>」，設定跟第 4 步一樣，只有日期改選「重複項目 › <b>結束日期</b>」。
            </li>
            <li>
              搜尋「辭典」或「字典」，加入「<b>辭典</b>」（Dictionary），放在重複裡面最後。按「新增項目 › 文字」5 次，左邊打英文、右邊點一下選變數：
              <br />・<code>title</code> → 重複項目 › 標題
              <br />・<code>start</code> → 第 4 步的「已格式化的日期」
              <br />・<code>end</code> → 第 5 步的「已格式化的日期」
              <br />・<code>allDay</code> → 重複項目 › 是否全天（全天）
              <br />・<code>location</code> → 重複項目 › 位置（不想送地點就不要加這一項）
            </li>
            <li>
              在「<b>結束重複</b>」的<b>下面</b>（重複外面），搜尋「URL」，加入「<b>取得 URL 的內容</b>」（Get Contents of URL）：
              <br />・藍色的 URL 位置貼上 <b>① 網址</b>。
              <br />・按「顯示更多」：「方法」選 <b>POST</b>。
              <br />・「標頭」按兩次「新增新的標頭」：第一個左邊打 <code>apikey</code>、右邊貼 <b>②</b>；第二個左邊打 <code>Authorization</code>、右邊貼 <b>③</b>。
              <br />・「要求主體」選 <b>JSON</b>，按「新增新的欄位」兩次：第一個選「文字」，左邊 <code>p_key</code>、右邊貼 <b>④ 連接碼</b>；第二個選「陣列」，左邊 <code>p_events</code>，右邊長按選變數「<b>重複結果</b>」。
            </li>
            <li>
              按右下角 ▶ 試跑。第一次會問能不能讀行事曆、能不能連到網路，都選允許。最後看到 <code>{'"ok": true'}</code> 和 <code>count</code>（送了幾筆）就成功了，回 Mothership 的公司行事曆分頁按「重新讀取」。
            </li>
          </ol>
          <h4>讓它每天自己跑（不用再按）</h4>
          <ol className="company-steps small">
            <li>捷徑 App 下方點「<b>自動化</b>」→ 右上角「<b>＋</b>」（第一次會直接出現「新增自動化」）。</li>
            <li>選「<b>特定時間</b>」（Time of Day）→ 設 <b>07:00</b>、「<b>每天</b>」→ 選「<b>立即執行</b>」（不要選「執行前確認」），「執行時通知」可以關掉 → 「下一步」。</li>
            <li>選剛剛做的「<b>公司行事曆</b>」捷徑，完成。</li>
            <li>想更新得勤一點，照同樣方式再加 12:30、17:30 兩個。</li>
          </ol>
          <p className="muted small">換了連接碼，要回捷徑把 p_key 改成新的。手機沒網路或關機時那次不會送，下一次會補上最新的。</p>
          <p className="muted small">
            做好之後可以分享給同事：捷徑上長按 › 分享 › 拷貝 iCloud 連結。分享前先把 p_key 換成空白或「請貼上你的連接碼」，同事要換成他自己在 Mothership 產生的連接碼，網址和 apikey 都一樣不用改。
          </p>
        </>
      )}
    </section>
  )
}
