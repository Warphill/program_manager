import { useEffect, useState } from 'react'
import { ExternalLink, FileText, Paperclip, Search, X } from 'lucide-react'
import type { Card, CardAttachment } from '../types'
import { GrabitError, formatSize, grabitAccess, grabitFiles, grabitShare, grabitSharedAccess, grabitSharedRevoke, grabitSources, useGrabit } from '../grabit'
import type { GrabitConnection, GrabitFile } from '../grabit'

/**
 * 卡片 › 附件: Grabit files linked to the card. The card keeps the reference plus a share pass for that one file,
 * made with the attacher's access, so anyone who can see the card can open it (Grabit gives a 5-minute link).
 * Older attachments without a pass are opened with the viewer's own Grabit key.
 */
export function GrabitAttachments({
  card,
  readOnly,
  me,
  update,
}: {
  card: Card
  readOnly: boolean
  /** Member id written as linkedBy. */
  me?: string
  update: (patch: Partial<Card>) => void
}) {
  const { conn } = useGrabit()
  const [picking, setPicking] = useState(false)
  const [note, setNote] = useState('')
  const [attaching, setAttaching] = useState(false)
  const [unavailable, setUnavailable] = useState<Record<number, string>>({})
  const list = card.attachments ?? []
  if (conn === null && list.length === 0) return null // not connected and nothing attached: keep the card tidy

  const open = async (a: CardAttachment) => {
    const shared = !!(a.share && a.url)
    if (!shared && !conn) return setNote('這個附件是舊的掛法，要先到「設定 → 和其他 App 連動 → Grabit」連接你的 Grabit 才能開啟。')
    // Open the tab first (in the click) so Safari doesn't block it as a pop-up, then point it at the file.
    const tab = window.open('about:blank', '_blank')
    try {
      const r = shared ? await grabitSharedAccess(a.url!, a.share!, true) : await grabitAccess(conn!, a.fileId, true)
      if (tab) tab.location.replace(r.url)
      else window.open(r.url, '_blank')
      setNote('')
    } catch (e) {
      tab?.close()
      const err = e as GrabitError
      if (err.status === 404)
        setUnavailable((u) => ({ ...u, [a.fileId]: shared ? '分享已撤銷，或掛上的人已經沒有權限' : '在 Grabit 找不到，或你沒有這個群組的權限' }))
      else setNote(err.message)
    }
  }
  const remove = (a: CardAttachment) => {
    update({ attachments: list.filter((x) => x.fileId !== a.fileId) })
    // Taken off the card: the share pass shouldn't open the file any more.
    if (a.share && a.url) grabitSharedRevoke(a.url, a.share).catch(() => undefined)
  }
  const attach = async (files: GrabitFile[]) => {
    if (!conn) return
    setAttaching(true)
    const now = new Date().toISOString()
    const fresh = files.filter((f) => !list.some((x) => x.fileId === f.id))
    const added = await Promise.all(
      fresh.map(async (f): Promise<CardAttachment> => {
        const base: CardAttachment = { provider: 'grabit', fileId: f.id, name: f.name, source: f.source_name, linkedAt: now, url: conn.url, ...(me ? { linkedBy: me } : {}) }
        try {
          const { share } = await grabitShare(conn, f.id, `Mothership 卡片：${card.title}`.slice(0, 120))
          return { ...base, share }
        } catch {
          return base // older Grabit without sharing: viewers open it with their own key
        }
      }),
    )
    update({ attachments: [...list, ...added] })
    setAttaching(false)
    setPicking(false)
  }

  return (
    <section>
      <h4>
        <Paperclip size={15} /> 附件 {list.length > 0 && <span className="muted">({list.length})</span>}
      </h4>
      {list.map((a) => (
        <div key={a.fileId} className={'attachment' + (unavailable[a.fileId] ? ' unavailable' : '')}>
          <FileText size={16} />
          <button className="attachment-name" onClick={() => void open(a)} title="在新分頁開啟（從 Grabit）">
            {a.name}
          </button>
          <span className="muted small">{unavailable[a.fileId] ?? a.source ?? 'Grabit'}</span>
          <button className="icon-btn" aria-label="開啟" title="開啟" onClick={() => void open(a)}>
            <ExternalLink size={14} />
          </button>
          {!readOnly && (
            <button className="icon-btn" aria-label="解除關聯" title="解除關聯（Grabit 裡的原檔不會刪除）" onClick={() => remove(a)}>
              <X size={14} />
            </button>
          )}
        </div>
      ))}
      {!readOnly && conn && (
        <button className="btn" onClick={() => setPicking(true)}>
          <Paperclip size={14} /> 從 Grabit 選取
        </button>
      )}
      {conn === null && list.some((a) => !a.share) && <p className="muted small">有些附件是舊的掛法，要到「設定 → 和其他 App 連動 → Grabit」連接你的 Grabit 後才能開啟。</p>}
      {list.some((a) => a.share) && <p className="muted small">看得到這張卡片的人都能開這些附件（只限這幾個檔案，不需要 Grabit 帳號）。</p>}
      {note && <p className="error-text">{note}</p>}
      {picking && conn && (
        <GrabitPicker
          conn={conn}
          already={new Set(list.map((a) => a.fileId))}
          busy={attaching}
          onClose={() => setPicking(false)}
          onPick={(files) => void attach(files)}
        />
      )}
    </section>
  )
}

/** Search Grabit and tick files to attach. */
function GrabitPicker({
  conn,
  already,
  busy,
  onClose,
  onPick,
}: {
  conn: GrabitConnection
  already: Set<number>
  busy: boolean
  onClose: () => void
  onPick: (files: GrabitFile[]) => void
}) {
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [source, setSource] = useState('')
  const [sources, setSources] = useState<{ id: string; name: string }[]>([])
  const [files, setFiles] = useState<GrabitFile[] | null>(null)
  const [next, setNext] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState<Map<number, GrabitFile>>(new Map())

  useEffect(() => {
    grabitSources(conn).then(
      (r) => setSources(r.sources),
      () => setSources([]),
    )
  }, [conn])
  useEffect(() => {
    let alive = true
    grabitFiles(conn, { q: query, source }).then(
      (r) => {
        if (!alive) return
        setFiles(r.files)
        setNext(r.next_offset)
        setError('')
      },
      (e) => alive && setError((e as Error).message),
    )
    return () => {
      alive = false
    }
  }, [conn, query, source])

  const more = async () => {
    if (next == null) return
    const r = await grabitFiles(conn, { q: query, source, offset: next })
    setFiles((f) => [...(f ?? []), ...r.files])
    setNext(r.next_offset)
  }
  const toggle = (f: GrabitFile) =>
    setPicked((m) => {
      const n = new Map(m)
      if (n.has(f.id)) n.delete(f.id)
      else n.set(f.id, f)
      return n
    })

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal grabit-picker" onMouseDown={(e) => e.stopPropagation()}>
        <div className="grabit-picker-head">
          <h3>從 Grabit 選取檔案</h3>
          <button className="icon-btn" aria-label="關閉" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            setQuery(q)
          }}
        >
          <input autoFocus placeholder="搜尋檔名、內容…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn">
            <Search size={14} /> 搜尋
          </button>
        </form>
        <select value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">所有群組</option>
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {error && <p className="error-text">{error}</p>}
        <div className="grabit-list">
          {files === null && !error && <p className="muted small">讀取中…</p>}
          {files?.length === 0 && <p className="muted small">找不到檔案。</p>}
          {files?.map((f) => {
            const on = picked.has(f.id) || already.has(f.id)
            return (
              <label key={f.id} className={'grabit-row' + (already.has(f.id) ? ' already' : '')}>
                <input type="checkbox" checked={on} disabled={already.has(f.id)} onChange={() => toggle(f)} />
                <span className="grabit-row-main">
                  <strong>{f.name}</strong>
                  <span className="muted small">
                    {f.source_name}・{f.received_at.slice(0, 10)}
                    {f.size != null ? `・${formatSize(f.size)}` : ''}
                    {already.has(f.id) ? '・已關聯' : ''}
                  </span>
                </span>
              </label>
            )
          })}
          {next != null && (
            <button className="btn small" onClick={() => void more()}>
              載入更多
            </button>
          )}
        </div>
        <div className="row grabit-picker-foot">
          <span className="muted small">已選 {picked.size} 個</span>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn primary" disabled={picked.size === 0 || busy} onClick={() => onPick([...picked.values()])}>
            {busy ? '關聯中…' : '關聯所選檔案'}
          </button>
        </div>
      </div>
    </div>
  )
}
