// Extension tabs (擴充分頁): optional full-page tabs that each person turns on for themselves.
import type { AppState, Extensions, TabId, ViewKind } from './types'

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

export const TAB_IDS: TabId[] = ['home', 'split', 'folio', 'company']
export const TAB_NAMES: Record<TabId, string> = { home: '看板', split: '雙層模式', folio: 'Folio 筆記', company: '公司行事曆' }

/** The top buttons in the person's order (ones they haven't placed yet keep their default place at the end). */
export function tabOrder(tabs: AppState['tabs']): TabId[] {
  const saved = (tabs?.order ?? []).filter((t) => TAB_IDS.includes(t))
  return [...new Set([...saved, ...TAB_IDS])]
}

export const VIEW_IDS: ViewKind[] = ['board', 'table', 'calendar', 'timeline', 'dashboard', 'review']
export const VIEW_NAMES: Record<ViewKind, string> = { board: '看板', table: '表格', calendar: '行事曆', timeline: '時間軸', dashboard: '儀表板', review: '回顧' }

/** A board's view tabs in the person's order. */
export function viewOrder(views: AppState['views']): ViewKind[] {
  const saved = (views?.order ?? []).filter((v) => VIEW_IDS.includes(v))
  return [...new Set([...saved, ...VIEW_IDS])]
}
