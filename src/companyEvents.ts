// Company calendar (read-only) events as the iPhone Shortcut sends them, turned into days to show.

export interface CompanyEvent {
  title: string
  /** YYYY-MM-DD the event starts (local to the phone that sent it). */
  date: string
  /** Last day it covers, YYYY-MM-DD (same as `date` for a one-day event). */
  lastDate: string
  /** "09:00–10:30" for timed events; null when all day. */
  time: string | null
  location: string
}

const DATE = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}))?/

const truthy = (v: unknown) => v === true || (typeof v === 'string' && /^(true|yes|1|是)$/i.test(v.trim()))

function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/**
 * Reads the events as stored by company_calendar_push(). Dates are ISO 8601 as Shortcuts writes them
 * ("2026-12-01T09:00:00+08:00"); the wall-clock part is used as is, so times show as they do on the phone.
 * Anything without a readable start date is skipped.
 */
export function parseCompanyEvents(raw: unknown): CompanyEvent[] {
  if (!Array.isArray(raw)) return []
  const out: CompanyEvent[] = []
  for (const e of raw) {
    if (!e || typeof e !== 'object') continue
    const r = e as Record<string, unknown>
    const s = DATE.exec(String(r.start ?? '').trim())
    if (!s) continue
    const en = DATE.exec(String(r.end ?? '').trim())
    const allDay = truthy(r.allDay) || !s[2]
    let lastDate = en ? en[1] : s[1]
    // An all-day event ends at midnight of the day after its last day.
    if (allDay && en && lastDate > s[1] && (!en[2] || (en[2] === '00' && en[3] === '00'))) lastDate = addDays(lastDate, -1)
    if (lastDate < s[1]) lastDate = s[1]
    const time = allDay ? null : `${s[2]}:${s[3]}` + (en?.[2] && lastDate === s[1] ? `–${en[2]}:${en[3]}` : '')
    out.push({
      title: String(r.title ?? '').trim() || '（沒有標題）',
      date: s[1],
      lastDate,
      time,
      location: String(r.location ?? '').trim(),
    })
  }
  return out
}

/** Days from `from` for `days` days, each with the events on it (all-day first, then by time). */
export function eventsByDay(events: CompanyEvent[], from: string, days: number): { date: string; events: CompanyEvent[] }[] {
  const out: { date: string; events: CompanyEvent[] }[] = []
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i)
    const on = events
      .filter((e) => e.date <= date && e.lastDate >= date)
      .sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title))
    if (on.length) out.push({ date, events: on })
  }
  return out
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Whole weeks (Sunday to Saturday) covering the month that is `offset` months from `today`'s month. */
export function monthDays(today: Date, offset: number): { year: number; month: number; days: string[] } {
  const first = new Date(today.getFullYear(), today.getMonth() + offset, 1)
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0)
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay())
  const count = Math.ceil((first.getDay() + last.getDate()) / 7) * 7
  const days = Array.from({ length: count }, (_, i) => ymd(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)))
  return { year: first.getFullYear(), month: first.getMonth() + 1, days }
}
