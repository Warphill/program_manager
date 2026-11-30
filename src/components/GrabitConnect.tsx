import { useEffect, useState } from 'react'
import { Link2, Unlink } from 'lucide-react'
import { grabitMe, grabitTableMissing, loadGrabit, normalizeGrabitUrl, removeGrabit, saveGrabit } from '../grabit'
import type { GrabitConnection } from '../grabit'
import { ConfirmButton } from './controls'

/** 設定 › 連接 › Grabit: connect with the read-only key made in Grabit (個人設定 › 外部連線金鑰). */
export function GrabitConnect({ userId }: { userId: string }) {
  const [conn, setConn] = useState<GrabitConnection | null | undefined>(undefined)
  const [state, setState] = useState<'ready' | 'missing-sql' | 'error'>('ready')
  const [url, setUrl] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    loadGrabit(userId, true).then(
      (c) => {
        setConn(c)
        if (c) setUrl(c.url)
      },
      (e) => {
        setConn(null)
        setState(grabitTableMissing(e) ? 'missing-sql' : 'error')
        setNote((e as { message?: string }).message ?? '')
      },
    )
  }, [userId])

  const connect = async () => {
    const base = normalizeGrabitUrl(url)
    if (!base) return setNote('網址要是 https:// 開頭，例如 https://grabit.你的名字.workers.dev')
    if (!token.trim().startsWith('gbt_')) return setNote('金鑰是 gbt_ 開頭的一串字，到 Grabit 的「個人設定 → 外部連線金鑰」產生。')
    setBusy(true)
    try {
      const me = await grabitMe({ url: base, token: token.trim() })
      const next = { url: base, token: token.trim(), account: me.email }
      await saveGrabit(userId, next)
      setConn(next)
      setToken('')
      setNote('')
    } catch (e) {
      setNote((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const disconnect = async () => {
    await removeGrabit(userId)
    setConn(null)
  }

  return (
    <section>
      <p className="muted small">
        連接後，卡片裡可以「從 Grabit 選取」LINE 群組傳來的檔案當附件，點了直接開啟原檔。檔案還是放在 Grabit，Mothership 只記檔名和檔案編號。
      </p>
      <p className="muted small">
        用的是<b>你自己的</b> Grabit 權限：你在 Grabit 看不到的群組，這裡也看不到。共用專案裡別人關聯的檔案，你要在 Grabit 也有那個群組的權限才打得開。
      </p>
      {state === 'missing-sql' && <p className="error-text">還差一步：到 Supabase 的 SQL Editor 執行 repo 裡的 supabase/grabit.sql，再重新打開這一頁。</p>}
      {state === 'error' && <p className="error-text">讀不到連接設定：{note}</p>}
      {conn === undefined && state === 'ready' && <p className="muted small">讀取中…</p>}
      {conn && (
        <>
          <p className="ok-text">
            已連接 {conn.account ?? ''}（{new URL(conn.url).host}）
          </p>
          <ConfirmButton className="btn" confirmText="再按一次：中斷連接" onConfirm={() => void disconnect()}>
            <Unlink size={14} /> 中斷連接
          </ConfirmButton>
        </>
      )}
      {conn === null && state === 'ready' && (
        <form
          className="icloud-form"
          onSubmit={(e) => {
            e.preventDefault()
            void connect()
          }}
        >
          <ol className="company-steps small">
            <li>打開你的 Grabit →左下角你的名字（個人設定）→「外部連線金鑰」→「產生新金鑰」→ 複製。</li>
            <li>回到這裡，填 Grabit 的網址、貼上金鑰，按「連接」。</li>
          </ol>
          <input type="url" inputMode="url" placeholder="Grabit 網址，例如 https://grabit.amy.workers.dev" value={url} onChange={(e) => setUrl(e.target.value)} />
          <input type="password" autoComplete="off" placeholder="金鑰（gbt_ 開頭）" value={token} onChange={(e) => setToken(e.target.value)} />
          <button className="btn primary" disabled={busy || !url || !token}>
            <Link2 size={14} /> 連接
          </button>
        </form>
      )}
      {conn === null && note && state === 'ready' && <p className="error-text">{note}</p>}
    </section>
  )
}
