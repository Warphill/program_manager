// Grabit (LINE file archive) connection: each person's own read-only key, kept in Supabase
// (supabase/grabit.sql, readable only by its owner). Calls go straight from the browser to Grabit's
// /ext/v1 API with that key; Grabit applies that person's permissions to every call.
import { useEffect, useState } from 'react'
import { supabase, usesSupabase } from './supabase'

export interface GrabitConnection {
  url: string
  token: string
  account: string | null
}

export interface GrabitFile {
  id: number
  name: string
  ext: string
  mime_type: string | null
  size: number | null
  source_id: string
  source_name: string
  folder_path: string | null
  received_at: string
  summary: string | null
}

export class GrabitError extends Error {
  readonly status: number
  readonly code: string
  constructor(message: string, status: number, code: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** 42P01 / PGRST205: supabase/grabit.sql hasn't been run yet. */
export const grabitTableMissing = (e: unknown) => ['42P01', 'PGRST205'].includes((e as { code?: string })?.code ?? '')

export function normalizeGrabitUrl(input: string): string | null {
  let t = input.trim()
  if (!t) return null
  if (!/^https?:\/\//i.test(t)) t = 'https://' + t
  try {
    const u = new URL(t)
    if (u.protocol !== 'https:' || u.username || u.password) return null
    return u.origin
  } catch {
    return null
  }
}

let cache: { userId: string; conn: Promise<GrabitConnection | null> } | null = null

export function loadGrabit(userId: string, fresh = false): Promise<GrabitConnection | null> {
  if (!fresh && cache?.userId === userId) return cache.conn
  const conn = (async () => {
    const { data, error } = await supabase!.from('grabit_connections').select('url, token, account').eq('user_id', userId).maybeSingle()
    if (error) throw error
    return data ? { url: data.url as string, token: data.token as string, account: (data.account as string | null) ?? null } : null
  })()
  cache = { userId, conn }
  conn.catch(() => {
    if (cache?.conn === conn) cache = null
  })
  return conn
}

export async function saveGrabit(userId: string, conn: GrabitConnection): Promise<void> {
  const { error } = await supabase!.from('grabit_connections').upsert({ user_id: userId, url: conn.url, token: conn.token, account: conn.account })
  if (error) throw error
  cache = { userId, conn: Promise.resolve(conn) }
}

export async function removeGrabit(userId: string): Promise<void> {
  const { error } = await supabase!.from('grabit_connections').delete().eq('user_id', userId)
  if (error) throw error
  cache = { userId, conn: Promise.resolve(null) }
}

async function call<T>(conn: { url: string; token: string }, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(conn.url + '/ext/v1' + path, {
      ...init,
      headers: { ...(conn.token ? { Authorization: `Bearer ${conn.token}` } : {}), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    })
  } catch {
    throw new GrabitError('連不到 Grabit，請檢查網址或網路', 0, 'network')
  }
  const data = (await res.json().catch(() => null)) as { error?: string; message?: string } | null
  if (!res.ok) throw new GrabitError(data?.message ?? `Grabit 回應 HTTP ${res.status}`, res.status, data?.error ?? 'http')
  return data as T
}

export const grabitMe = (conn: { url: string; token: string }) => call<{ email: string; name: string | null; role: string }>(conn, '/me')

export const grabitSources = (conn: GrabitConnection) => call<{ sources: { id: string; name: string; file_count: number }[] }>(conn, '/sources')

export function grabitFiles(conn: GrabitConnection, opts: { q?: string; source?: string; offset?: number }) {
  const p = new URLSearchParams({ limit: '30' })
  if (opts.q?.trim()) p.set('q', opts.q.trim())
  if (opts.source) p.set('source', opts.source)
  if (opts.offset) p.set('offset', String(opts.offset))
  return call<{ files: GrabitFile[]; next_offset: number | null }>(conn, '/files?' + p.toString())
}

/** A 5-minute link to open the file; Grabit checks this person's access again first. */
export const grabitAccess = (conn: GrabitConnection, fileId: number, inline: boolean) =>
  call<{ url: string; expires_at: string; name: string }>(conn, `/files/${fileId}/access`, { method: 'POST', body: JSON.stringify({ inline }) })

/**
 * A share pass for this one file, made with the attacher's own access. Kept on the card, it lets anyone who can see
 * the card open that file (no Grabit account needed); Grabit drops it when revoked or when the attacher loses access.
 */
export const grabitShare = (conn: GrabitConnection, fileId: number, label: string) =>
  call<{ share: string }>(conn, `/files/${fileId}/share`, { method: 'POST', body: JSON.stringify({ label }) })

/** Open a shared attachment: no key, just the share pass kept on the card. */
export const grabitSharedAccess = (url: string, share: string, inline: boolean) =>
  call<{ url: string; expires_at: string; name: string }>({ url, token: '' }, '/shared/access', { method: 'POST', body: JSON.stringify({ share, inline }) })

/** Revoke a share pass (the attachment was taken off the card). */
export const grabitSharedRevoke = (url: string, share: string) =>
  call<{ revoked: number }>({ url, token: '' }, '/shared/revoke', { method: 'POST', body: JSON.stringify({ share }) })

/** The signed-in person's Grabit connection: undefined while loading, null when not connected. */
export function useGrabit(): { conn: GrabitConnection | null | undefined; userId: string | null } {
  const [userId, setUserId] = useState<string | null>(null)
  const [conn, setConn] = useState<GrabitConnection | null | undefined>(() => (usesSupabase() && supabase ? undefined : null))
  useEffect(() => {
    if (!usesSupabase() || !supabase) return
    let alive = true
    supabase.auth.getSession().then(({ data }) => {
      const id = data.session?.user.id ?? null
      if (!alive) return
      setUserId(id)
      if (!id) return setConn(null)
      loadGrabit(id).then(
        (c) => alive && setConn(c),
        () => alive && setConn(null),
      )
    })
    return () => {
      alive = false
    }
  }, [])
  return { conn, userId }
}

export function formatSize(n: number | null): string {
  if (n == null) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
