import { createClient } from '@supabase/supabase-js'
import { describeDoc, logSync } from './synclog'
import { sharedDocId, splitDocId } from './docids'

/**
 * Supabase backend for the self-hosted site (GitHub Pages / Vercel).
 *
 * Configured at build time with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. The anon key is meant
 * to be public: row level security (see supabase/schema.sql) limits every user to their own rows.
 * Without these variables the app runs as before (claude.ai cloud, or this browser only).
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase = url && key ? createClient(url, key) : null

/** The claude.ai artifact runtime takes precedence when the page runs there. */
export const usesSupabase = () => !!supabase && !window.claude

const TABLE = 'user_docs'
const SHARED = 'project_docs'

/** Ask the open collection to read everything again (after joining, creating or leaving a shared project). */
export const RELOAD_EVENT = 'mothership:reload-docs'
export const reloadDocs = () => window.dispatchEvent(new Event(RELOAD_EVENT))

function toDbError(e: { message?: string; code?: string; status?: number } | null): ClaudeDbError {
  const msg = e?.message ?? ''
  if (e?.status === 413 || /too large|payload/i.test(msg)) return { code: 'invalid_argument', message: msg }
  return { code: 'unavailable', message: msg }
}

/**
 * The signed-in user's documents, exposed with the same shape as the artifact database collection
 * so sync.ts can use either. Live updates come from Supabase Realtime, with a full reload whenever
 * the tab becomes visible again to cover anything missed while the device slept.
 *
 * Documents named `p/<projectId>/…` (docids.ts) are a shared project's, stored in project_docs; row level
 * security (supabase/shared.sql) returns only the projects this user is a member of.
 */
export function supabaseCollection(userId: string): ClaudeDbCollection {
  const sb = supabase!
  // Where a document is stored: table and the columns that identify it.
  const place = (id: string): { table: string; key: Record<string, string> } => {
    const { projectId, doc } = splitDocId(id)
    return projectId
      ? { table: SHARED, key: { project_id: projectId, doc_id: doc } }
      : { table: TABLE, key: { user_id: userId, doc_id: id } }
  }
  const match = <Q,>(q: Q, key: Record<string, string>): Q => {
    let out = q as unknown as { eq(column: string, value: string): unknown }
    for (const [k, v] of Object.entries(key)) out = out.eq(k, v) as typeof out
    return out as Q
  }
  return {
    doc: (id) => {
      const { table, key } = place(id)
      return {
        async set(data) {
          const { error } = await sb.from(table).upsert({ ...key, data, updated_at: new Date().toISOString() })
          if (error) throw toDbError(error)
        },
        async delete() {
          const { error } = await match(sb.from(table).delete(), key)
          if (error) throw toDbError(error)
        },
        async setIf(data, expect) {
          const updated_at = new Date().toISOString()
          const current = async () => {
            const { data: row, error } = await match(sb.from(table).select('data'), key).maybeSingle()
            if (error) throw toDbError(error)
            return (row?.data as Record<string, unknown> | undefined) ?? null
          }
          if (expect === undefined) {
            const { error } = await sb.from(table).insert({ ...key, data, updated_at })
            if (!error) return { ok: true }
            if (error.code !== '23505') throw toDbError(error)
            return { ok: false, current: await current() }
          }
          if (expect === 0) {
            // Documents saved before revisions existed have no _rev at all.
            const now = await current()
            if (now && typeof now._rev === 'number' && now._rev !== 0) return { ok: false, current: now }
            await this.set(data)
            return { ok: true }
          }
          const { data: rows, error } = await match(sb.from(table).update({ data, updated_at }), key)
            .eq('data->>_rev', String(expect))
            .select('doc_id')
          // 40001: the database's newer-revision-only rule (schema.sql) refused it; also a conflict.
          if (error && error.code !== '40001') throw toDbError(error)
          return !error && rows.length ? { ok: true } : { ok: false, current: await current() }
        },
      }
    },
    onSnapshot(next, onError) {
      const docs = new Map<string, Record<string, unknown>>()
      let loaded = false
      let stopped = false

      const emit = () => {
        if (stopped || !loaded) return
        next({
          docs: [...docs].map(([id, data]) => ({ id, exists: true, data: () => data })),
          empty: docs.size === 0,
          metadata: { fromCache: false, hasPendingWrites: false },
        })
      }

      /** Every row of a table this user can read, keyed by document name. */
      const readAll = async (table: string, name: (row: Record<string, string>) => string, own: boolean) => {
        const out = new Map<string, Record<string, unknown>>()
        for (let from = 0; ; from += 1000) {
          let q = sb.from(table).select(own ? 'doc_id, data' : 'project_id, doc_id, data')
          if (own) q = q.eq('user_id', userId)
          const { data, error } = await q.range(from, from + 999)
          if (error) return { error }
          for (const row of data as unknown as Record<string, unknown>[])
            out.set(name(row as Record<string, string>), row.data as Record<string, unknown>)
          if (data.length < 1000) break
        }
        return { docs: out }
      }

      const reload = async () => {
        const own = await readAll(TABLE, (r) => r.doc_id, true)
        if (own.error) {
          if (!loaded) onError?.(toDbError(own.error))
          return
        }
        const shared = await readAll(SHARED, (r) => sharedDocId(r.project_id, r.doc_id), false)
        // Before shared.sql has been run the table doesn't exist: carry on with the user's own documents.
        if (shared.error) logSync(`讀不到共用專案：${shared.error.message}`)
        // Only when it couldn't be read at all: keep the shared documents already here rather than dropping them.
        const fresh = new Map(own.docs)
        if (shared.docs) for (const [k, v] of shared.docs) fresh.set(k, v)
        else for (const [k, v] of docs) if (splitDocId(k).projectId) fresh.set(k, v)
        docs.clear()
        for (const [k, v] of fresh) docs.set(k, v)
        logSync(`重新讀取雲端：${fresh.size} 份`)
        loaded = true
        emit()
      }

      const apply = (id: string, data: Record<string, unknown> | undefined) => {
        if (!data) {
          // Realtime leaves out rows it finds too large; read them instead.
          logSync(`即時更新 ${id} 沒帶內容，重新讀取`)
          void reload()
          return
        }
        const { _rev, ...body } = data
        logSync(`即時更新 ${describeDoc(id, JSON.stringify(body), typeof _rev === 'number' ? _rev : undefined)}`)
        docs.set(id, data)
        emit()
      }

      const channel = sb
        .channel('user-docs-' + userId)
        .on('postgres_changes', { event: '*', schema: 'public', table: TABLE, filter: `user_id=eq.${userId}` }, (payload) => {
          if (payload.eventType === 'DELETE') {
            // Delete events carry only the primary key and are not filtered server-side.
            const old = payload.old as { user_id?: string; doc_id?: string }
            if (old.user_id !== userId || !old.doc_id) return
            docs.delete(old.doc_id)
            emit()
          } else {
            const row = payload.new as { doc_id: string; data?: Record<string, unknown> }
            apply(row.doc_id, row.data)
          }
        })
        .subscribe()
      // Its own channel, so a site that hasn't run shared.sql yet keeps its own live updates.
      // Row level security limits these to the projects this user is in.
      const sharedChannel = sb
        .channel('project-docs-' + userId)
        .on('postgres_changes', { event: '*', schema: 'public', table: SHARED }, (payload) => {
          if (payload.eventType === 'DELETE') {
            const old = payload.old as { project_id?: string; doc_id?: string }
            if (!old.project_id || !old.doc_id) return
            const id = sharedDocId(old.project_id, old.doc_id)
            if (docs.delete(id)) emit()
          } else {
            const row = payload.new as { project_id: string; doc_id: string; data?: Record<string, unknown> }
            apply(sharedDocId(row.project_id, row.doc_id), row.data)
          }
        })
        .subscribe()

      const onVisible = () => document.visibilityState === 'visible' && void reload()
      const onReload = () => void reload()
      document.addEventListener('visibilitychange', onVisible)
      window.addEventListener(RELOAD_EVENT, onReload)
      void reload()

      return () => {
        stopped = true
        document.removeEventListener('visibilitychange', onVisible)
        window.removeEventListener(RELOAD_EVENT, onReload)
        void sb.removeChannel(channel)
        void sb.removeChannel(sharedChannel)
      }
    },
  }
}
