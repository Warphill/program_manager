// Company calendar (read-only), sent from the person's iPhone by a Shortcuts automation.
// See supabase/company-calendar.sql for the table and the push function the Shortcut calls.
import { supabase } from './supabase'
import { parseCompanyEvents } from './companyEvents'
import type { CompanyEvent } from './companyEvents'

export interface CompanySnapshot {
  events: CompanyEvent[]
  /** When the phone last sent the calendar; null if it never has. */
  receivedAt: string | null
}

/** 42P01 / PGRST205: supabase/company-calendar.sql hasn't been run yet. */
export const missingTable = (e: unknown) => {
  const code = (e as { code?: string })?.code
  return code === '42P01' || code === 'PGRST205'
}

export async function loadCompanyCalendar(userId: string): Promise<CompanySnapshot> {
  const { data, error } = await supabase!.from('company_calendar').select('events, received_at').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return { events: parseCompanyEvents(data?.events), receivedAt: (data?.received_at as string | undefined) ?? null }
}

export async function loadCompanyKey(userId: string): Promise<string | null> {
  const { data, error } = await supabase!.from('company_calendar_keys').select('key').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return (data?.key as string | undefined) ?? null
}

/** Creates the connection code, or replaces it (the Shortcut with the old one stops working). */
export async function rotateCompanyKey(userId: string): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  const { error } = await supabase!.from('company_calendar_keys').upsert({ user_id: userId, key })
  if (error) throw error
  return key
}

/** What the Shortcut's "取得 URL 內容" step needs: the address and the two headers. */
export function pushTarget(): { url: string; apikey: string } {
  const base = (import.meta.env.VITE_SUPABASE_URL as string).replace(/\/+$/, '')
  return { url: `${base}/rest/v1/rpc/company_calendar_push`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string }
}
