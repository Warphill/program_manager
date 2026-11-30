import { useState } from 'react'
import { ExternalLink, NotebookPen, RefreshCw } from 'lucide-react'

/**
 * 擴充分頁 › Folio: the person's own Folio, embedded full size. Folio keeps its own sign-in (同步密碼) and
 * data on its own site; Mothership only shows it. Some browsers (Safari on iPad and iPhone) keep an
 * embedded site's storage apart from the same site opened directly, so Folio may ask for the sync
 * password once inside the tab; "在新視窗開啟" is always there as the fallback.
 */
export function FolioView({ url, hidden }: { url: string; hidden: boolean }) {
  // Changing the key remounts the frame, which reloads Folio from scratch.
  const [reloads, setReloads] = useState(0)
  return (
    <main className="ext-page" hidden={hidden}>
      <div className="ext-bar">
        <span className="ext-title">
          <NotebookPen size={18} /> Folio
        </span>
        <span className="ext-host" title={url}>
          {new URL(url).host}
        </span>
        <span className="spacer" />
        <button className="btn" onClick={() => setReloads((n) => n + 1)} title="重新載入 Folio">
          <RefreshCw size={14} /> <span className="btn-label">重新載入</span>
        </button>
        <a className="btn" href={url} target="_blank" rel="noopener noreferrer" title="在新視窗開啟 Folio">
          <ExternalLink size={14} /> <span className="btn-label">在新視窗開啟</span>
        </a>
      </div>
      <iframe
        key={`${url}#${reloads}`}
        className="ext-frame"
        src={url}
        title="Folio"
        allow="clipboard-read; clipboard-write; fullscreen"
        referrerPolicy="no-referrer"
      />
    </main>
  )
}
