// Company calendar (read-only), sent from the person's iPhone by a Shortcuts automation.
// See supabase/company-calendar.sql for the table and the push function the Shortcut calls.
import { supabase } from './supabase'
import { parseCompanyEvents } from './companyEvents'
import type { CompanyEvent } from './companyEvents'

export interface CompanySnapshot {
  events: CompanyEvent[]
  /** Every calendar name the phone sent last time (the ready-made Shortcut sends all of them). */
  seen: string[]
  /** When the phone last sent the calendar; null if it never has. */
  receivedAt: string | null
}

/** 42P01 / PGRST205: supabase/company-calendar.sql hasn't been run yet. */
export const missingTable = (e: unknown) => {
  const code = (e as { code?: string })?.code
  return code === '42P01' || code === 'PGRST205'
}

export async function loadCompanyCalendar(userId: string): Promise<CompanySnapshot> {
  const { data, error } = await supabase!.from('company_calendar').select('events, seen, received_at').eq('user_id', userId).maybeSingle()
  if (error) throw error
  const seen = Array.isArray(data?.seen) ? (data.seen as unknown[]).filter((x): x is string => typeof x === 'string') : []
  return { events: parseCompanyEvents(data?.events), seen, receivedAt: (data?.received_at as string | undefined) ?? null }
}

export async function loadCompanyKey(userId: string): Promise<{ key: string; calendars: string[] | null } | null> {
  const { data, error } = await supabase!.from('company_calendar_keys').select('key, calendars').eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!data?.key) return null
  return { key: data.key as string, calendars: (data.calendars as string[] | null) ?? null }
}

/** Which of the phone's calendars to keep; the next time the phone sends, only these are stored. */
export async function saveCompanyCalendars(userId: string, calendars: string[]): Promise<void> {
  const { error } = await supabase!.from('company_calendar_keys').update({ calendars }).eq('user_id', userId)
  if (error) throw error
}

/** Creates the connection code, or replaces it (the Shortcut with the old one stops working). */
export async function rotateCompanyKey(userId: string): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  const { error } = await supabase!.from('company_calendar_keys').upsert({ user_id: userId, key })
  if (error) throw error
  return key
}
