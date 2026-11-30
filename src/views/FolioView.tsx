
/**
 * 擴充分頁 › Folio: the person's own Folio, embedded full size. Folio keeps its own sign-in (同步密碼) and
 * data on its own site; Mothership only shows it. Some browsers (Safari on iPad and iPhone) keep an
 * embedded site's storage apart from the same site opened directly, so Folio may ask for the sync
 * password once inside the tab; "在新視窗開啟" (top bar, next to 設定) is always there as the fallback.
 * `reloads`: bumped by the top bar's reload button; changing the key remounts the frame, which reloads Folio.
 */
export function FolioView({ url, hidden, reloads }: { url: string; hidden: boolean; reloads: number }) {
  return (
    <main className="ext-page" hidden={hidden}>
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
