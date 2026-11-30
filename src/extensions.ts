// Extension tabs (擴充分頁): optional full-page tabs that each person turns on for themselves.
import type { Extensions } from './types'

export function defaultExtensions(): Extensions {
  return { folio: { enabled: false, url: '' }, companyCalendar: { enabled: false } }
}

/** The person's extension settings, with defaults for anything not saved yet. */
export function extensionsOf(ext: Extensions | undefined): Extensions {
  const d = defaultExtensions()
  return { folio: { ...d.folio, ...ext?.folio }, companyCalendar: { ...d.companyCalendar, ...ext?.companyCalendar } }
}

/**
 * Cleans up a Folio address typed by the person: adds https:// when it is missing and drops a trailing
 * slash. Returns null for anything that isn't an https address (plain http only for this computer), so
 * the tab never loads a page over an unencrypted connection.
 */
export function normalizeFolioUrl(input: string): string | null {
  let text = input.trim()
  if (!text) return null
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'https://' + text
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null
  if (url.username || url.password) return null
  return (url.origin + url.pathname).replace(/\/+$/, '') + url.search
}

/** The Folio tab shows in the top bar only when it is on and has a usable address. */
export function folioUrl(ext: Extensions | undefined): string | null {
  const f = extensionsOf(ext).folio
  return f.enabled ? normalizeFolioUrl(f.url) : null
}
