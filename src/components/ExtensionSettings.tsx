import { useCallback, useEffect, useState } from 'react'
import { Copy, Download, Link2, RefreshCw } from 'lucide-react'
import type { AppState } from '../types'
import type { Action } from '../store'
import { extensionsOf, normalizeFolioUrl } from '../extensions'
import { ConfirmButton, Toggle } from './controls'
import { usesSupabase } from '../supabase'
import { loadCompanyCalendar, loadCompanyKey, missingTable, rotateCompanyKey, saveCompanyCalendars } from '../companyCalendar'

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

/** 設定 › 擴充分頁 › 公司行事曆: turn the tab on, install the ready-made iPhone Shortcut and pick the calendars. */
export function CompanyCalendarSettings({ state, dispatch, userId }: { state: AppState; dispatch: (a: Action) => void; userId?: string }) {
  const on = extensionsOf(state.extensions).companyCalendar.enabled
  const [conn, setConn] = useState<{ key: string; calendars: string[] | null } | null>(null)
  const [seen, setSeen] = useState<string[]>([])
  const [received, setReceived] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing-sql' | 'error'>('loading')
  const [note, setNote] = useState('')

  const supported = !!userId && usesSupabase()
  const refresh = useCallback(() => {
    if (!userId) return Promise.resolve()
    return Promise.all([loadCompanyKey(userId), loadCompanyCalendar(userId)]).then(
      ([k, snap]) => {
        setConn(k)
        setSeen(snap.seen)
        setReceived(snap.receivedAt)
        setStatus('ready')
      },
      (e: { message?: string }) => {
        setStatus(missingTable(e) ? 'missing-sql' : 'error')
        setNote(e?.message ?? '')
      },
    )
  }, [userId])
  useEffect(() => {
    if (supported) void refresh()
  }, [supported, refresh])

  if (!supported || !userId)
    return (
      <section>
        <p className="muted small">公司行事曆分頁要用自架版（Supabase 登入）的 Mothership，claude.ai 版和沒有登入的版本不能用。</p>
      </section>
    )

  const create = async () => {
    try {
      const key = await rotateCompanyKey(userId)
      setConn((c) => ({ key, calendars: c?.calendars ?? null }))
      setNote('')
    } catch (e) {
      setNote((e as { message?: string }).message ?? '建立失敗')
    }
  }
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
  const chosen = conn?.calendars ?? []
  const toggleCalendar = async (name: string, keep: boolean) => {
    const next = keep ? [...chosen.filter((c) => c !== name), name] : chosen.filter((c) => c !== name)
    try {
      await saveCompanyCalendars(userId, next)
      setConn((c) => (c ? { ...c, calendars: next } : c))
      setNote('已儲存。下次手機送來時（或現在到捷徑 App 點一次「公司行事曆」）就會只留下勾選的行事曆。')
    } catch (e) {
      setNote((e as { message?: string }).message ?? '儲存失敗')
    }
  }
  const shortcutUrl = new URL('company-calendar.shortcut', document.baseURI).toString()
  const signCommand = 'cd ~/Downloads && shortcuts sign --mode anyone --input company-calendar.shortcut --output 公司行事曆.shortcut && open .'

  return (
    <section>
      <Toggle label="在上方顯示公司行事曆分頁" checked={on} onChange={(enabled) => dispatch({ type: 'setExtension', kind: 'companyCalendar', patch: { enabled } })} />
      <p className="muted small">
        公司的 Exchange 在公司網路裡面，Mothership 連不進去。所以改由你的 iPhone（本來就看得到公司行事曆）每天自動把行程送過來。這個分頁只顯示，不會改到公司行事曆。
      </p>
      {status === 'loading' && <p className="muted small">讀取中…</p>}
      {status === 'missing-sql' && <p className="error-text">還差一步：到 Supabase 的 SQL Editor 執行 repo 裡的 supabase/company-calendar.sql，再重新打開這一頁。</p>}
      {status === 'error' && <p className="error-text">讀不到連接設定：{note}</p>}
      {status === 'ready' && !conn && (
        <button className="btn primary" onClick={() => void create()}>
          <Link2 size={14} /> 開始設定（產生連接碼）
        </button>
      )}
      {status === 'ready' && conn && (
        <>
          <h4>第 1 步：把捷徑裝到 iPhone（只要做一次）</h4>
          <ol className="company-steps small">
            <li>
              在 <b>Mac</b> 上打開這一頁，按這裡下載捷徑檔：
              <br />
              <a className="btn small" href={shortcutUrl} download="company-calendar.shortcut">
                <Download size={13} /> 下載捷徑檔
              </a>
            </li>
            <li>
              Mac 上打開「<b>終端機</b>」（按 ⌘ 空白鍵，打「終端機」），複製下面這一行貼上，按 Enter。等幾秒，會打開「下載項目」資料夾，裡面多一個「公司行事曆.shortcut」。
              {field('要貼到終端機的指令', signCommand)}
            </li>
            <li>
              把「公司行事曆.shortcut」用 <b>AirDrop</b> 傳到 iPhone → iPhone 上點「加入捷徑」。它問連接碼時，貼上這個：
              {field('連接碼', conn.key)}
            </li>
          </ol>
          <p className="muted small">同事要用的話，直接把這個「公司行事曆.shortcut」AirDrop 給他，他只要做第 3 步（貼他自己在這一頁產生的連接碼）。</p>

          <h4>第 2 步：試跑一次</h4>
          <p className="small">
            iPhone 打開「捷徑」App，點一下「公司行事曆」。第一次會問能不能讀行事曆、能不能連網路，都按「允許」。
          </p>

          <h4>第 3 步：勾選哪幾個是公司的行事曆</h4>
          {seen.length === 0 ? (
            <p className="muted small">
              {received ? '手機送來的行程沒有行事曆名稱，不用勾選。' : '還沒收到手機送來的資料。做完第 2 步之後按'}
              {!received && (
                <button className="btn small" onClick={() => void refresh()}>
                  <RefreshCw size={13} /> 重新整理
                </button>
              )}
            </p>
          ) : (
            <>
              <p className="muted small">捷徑會送出手機上所有行事曆的名稱，只有勾選的會存下來、顯示在分頁裡；沒勾的只知道名字，內容不會存。</p>
              {seen.map((name) => (
                <label key={name} className="check-row">
                  <input type="checkbox" checked={chosen.includes(name)} onChange={(e) => void toggleCalendar(name, e.target.checked)} />
                  <span>{name}</span>
                </label>
              ))}
              <p className="muted small">勾好後回 iPhone 再點一次「公司行事曆」捷徑，然後打開上方的「公司行事曆」分頁看看。</p>
            </>
          )}

          <h4>第 4 步：讓它每天自己跑</h4>
          <ol className="company-steps small">
            <li>捷徑 App 下方點「<b>自動化</b>」→ 右上角「<b>＋</b>」→「<b>特定時間</b>」。</li>
            <li>時間設 <b>07:00</b>、選「<b>每天</b>」→ 下面選「<b>立即執行</b>」→「下一步」。</li>
            <li>選「<b>公司行事曆</b>」，完成。想更新得勤一點，可以再加一個 12:30。</li>
          </ol>

          {note && <p className="ok-text">{note}</p>}
          <details className="small">
            <summary>其他</summary>
            <p className="muted small">送過來的只有標題、時間和地點，存在這個 Mothership 的 Supabase，每個人只看得到自己的。請確認符合公司的資料規定。</p>
            <ConfirmButton className="btn small" confirmText="再按一次：舊的連接碼會失效，捷徑要重新加入" onConfirm={() => void create()}>
              <RefreshCw size={13} /> 換一組連接碼
            </ConfirmButton>
          </details>
        </>
      )}
    </section>
  )
}
