/**
 * Names of the stored documents. Personal ones are `meta`, `trash`, `board-<id>`, `list-<id>` (in
 * user_docs). A shared project's board and lists are `p/<projectId>/board-<id>` and `p/<projectId>/list-<id>`
 * (in project_docs, see supabase/shared.sql), so sync.ts treats them like any other document and the
 * Supabase collection knows where each one is stored.
 */
export function sharedDocId(projectId: string, doc: string): string {
  return `p/${projectId}/${doc}`
}

export function splitDocId(id: string): { projectId: string | null; doc: string } {
  if (!id.startsWith('p/')) return { projectId: null, doc: id }
  const i = id.indexOf('/', 2)
  return i < 0 ? { projectId: null, doc: id } : { projectId: id.slice(2, i), doc: id.slice(i + 1) }
}

/** The document name without its project prefix (`list-x` for `p/…/list-x`). */
export const docName = (id: string) => splitDocId(id).doc
