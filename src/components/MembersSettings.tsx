import { useState } from 'react'
import { ChevronRight, Link2, Plus, Tag, Trash2, Users } from 'lucide-react'
import type { AppState, ID } from '../types'
import type { Action } from '../store'
import { ACCENT_SWATCHES } from '../theme'
import { ROLE_NAMES, useMembersContext, useProjectsContext } from '../projects'
import { Avatar } from './common'
import { ConfirmButton } from './controls'
import { ProfileSection } from './ShareDialog'

/**
 * 設定 › 成員與共用. With shared projects (Supabase site with shared.sql), people are accounts: this user's
 * name, the shared projects they're in, and the old name tags, which can be handed over to an account or
 * removed until none are left. Without them (claude.ai, this browser only), name tags are all there is.
 */
export function MembersSettings({ state, dispatch, onOpenBoard }: { state: AppState; dispatch: (a: Action) => void; onOpenBoard?: (id: ID) => void }) {
  const ctx = useProjectsContext()
  const members = useMembersContext()
  const shared = state.boardOrder.map((id) => state.boards[id]).filter((b) => b?.projectId)

  if (!ctx.available) return <LocalTags state={state} dispatch={dispatch} />

  return (
    <>
      <ProfileSection key={ctx.profile?.name ?? ""} />

      <section>
        <h4>
          <Users size={15} /> 共用專案
        </h4>
        {shared.length === 0 && <p className="muted small">還沒有共用專案。打開一個看板，按上方的「共用」就能把它轉成共用專案、邀請同事。</p>}
        {shared.map((b) => {
          const p = ctx.projects[b.projectId!]
          return (
            <button key={b.id} className="row project-row" onClick={() => onOpenBoard?.(b.id)}>
              <span className="share-avatars">
                {(p?.members ?? []).slice(0, 4).map((m) => (
                  <Avatar key={m.userId} member={{ id: m.userId, name: m.name, color: m.color }} size={22} />
                ))}
              </span>
              <span className="project-row-text">
                <strong>{b.title}</strong>
                <span className="muted small">
                  {p ? `${p.members.length} 人 · 你是${ROLE_NAMES[p.myRole]}` : '讀取中…'}
                </span>
              </span>
              <span className="spacer" />
              <ChevronRight size={16} />
            </button>
          )
        })}
        {shared.length > 0 && <p className="muted small">要邀請、移除成員或改角色，打開專案後按上方的「成員」。</p>}
      </section>

      {members.tags.length > 0 && <TagsToBind state={state} dispatch={dispatch} />}
    </>
  )
}

/** Old name tags: give each one's cards to a person's account, or remove it. */
function TagsToBind({ state, dispatch }: { state: AppState; dispatch: (a: Action) => void }) {
  const ctx = useProjectsContext()
  const members = useMembersContext()
  const [choice, setChoice] = useState<Record<ID, ID>>({})
  const people = new Map<ID, { name: string; color: string }>()
  for (const p of Object.values(ctx.projects)) for (const m of p.members) if (m.userId !== ctx.me) people.set(m.userId, m)
  const uses = (id: ID) => Object.values(state.cards).filter((c) => c.memberIds.includes(id)).length
  return (
    <section>
      <h4>
        <Tag size={15} /> 舊的名字標籤
      </h4>
      <p className="muted small">
        這些是共用專案出現以前的名字標籤，只有你看得到。把它綁定到同事的帳號，卡片上的指派和留言會換成那個人（同事要先加入你的某個共用專案）；用不到的直接刪除。全部處理完，這一區就會消失。
      </p>
      {members.tags.map((m) => {
        const to = choice[m.id] ?? ''
        return (
          <div key={m.id} className="row wrap tag-row">
            <Avatar member={m} size={24} />
            <span className="share-name">
              {m.name} <span className="muted small">（{uses(m.id)} 張卡片）</span>
            </span>
            <span className="spacer" />
            <select value={to} onChange={(e) => setChoice({ ...choice, [m.id]: e.target.value })} aria-label={`把 ${m.name} 綁定到`} disabled={!people.size}>
              <option value="">{people.size ? '綁定到…' : '還沒有可綁定的同事'}</option>
              {[...people].map(([id, p]) => (
                <option key={id} value={id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button className="btn small" disabled={!to} onClick={() => dispatch({ type: 'bindMember', memberId: m.id, toId: to })}>
              <Link2 size={13} /> 綁定
            </button>
            <ConfirmButton
              className="icon-btn"
              label={`刪除 ${m.name}`}
              confirmText="再按一次刪除（卡片上的這個名字會拿掉）"
              onConfirm={() => dispatch({ type: 'deleteMember', memberId: m.id })}
            >
              <Trash2 size={15} />
            </ConfirmButton>
          </div>
        )
      })}
    </section>
  )
}

/** Without accounts to share with: this user and their name tags, as before. */
function LocalTags({ state, dispatch }: { state: AppState; dispatch: (a: Action) => void }) {
  const [newMember, setNewMember] = useState('')
  return (
    <section>
      <p className="muted small">名字標籤只存在你自己的資料裡，可以貼在卡片上標示負責的人。自架（Supabase）版還能把看板共用給同事、指派給他們的帳號。</p>
      {state.members.map((m) => (
        <div key={m.id} className="row">
          <input
            type="color"
            value={m.color}
            onChange={(e) => dispatch({ type: 'updateMember', memberId: m.id, patch: { color: e.target.value } })}
          />
          <input value={m.name} onChange={(e) => dispatch({ type: 'updateMember', memberId: m.id, patch: { name: e.target.value } })} />
          <button
            className="icon-btn"
            disabled={m.id === state.currentMemberId}
            title={m.id === state.currentMemberId ? '無法刪除自己' : '刪除成員'}
            onClick={() => dispatch({ type: 'deleteMember', memberId: m.id })}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          if (!newMember.trim()) return
          dispatch({ type: 'addMember', name: newMember.trim(), color: ACCENT_SWATCHES[state.members.length % ACCENT_SWATCHES.length] })
          setNewMember('')
        }}
      >
        <input placeholder="新成員名稱" value={newMember} onChange={(e) => setNewMember(e.target.value)} />
        <button className="btn">
          <Plus size={14} /> 新增
        </button>
      </form>
    </section>
  )
}
