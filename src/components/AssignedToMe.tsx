import { UserRound } from 'lucide-react'
import type { AppState, ID } from '../types'
import { assignedCards, boardOfList } from '../store'
import { useProjectsContext } from '../projects'
import { DueBadge } from './common'

/**
 * 指派給我: open cards of shared projects assigned to this user. On the home page as a list, above the
 * split-mode lists as a strip. Shared cards can't be dragged into the top lists, so this is where they show.
 */
export function AssignedToMe({ state, openCard, compact }: { state: AppState; openCard: (id: ID) => void; compact?: boolean }) {
  const { me } = useProjectsContext()
  if (!me) return null
  const cards = assignedCards(state, me)
  if (!cards.length) return null
  const where = (listId: ID) => {
    const b = state.boards[boardOfList(state, listId) ?? '']
    return b ? `${b.title} › ${state.lists[listId]?.title ?? ''}` : ''
  }
  if (compact)
    return (
      <div className="assigned-strip" role="region" aria-label="指派給我">
        <span className="assigned-strip-head">
          <UserRound size={14} /> 指派給我 <b>{cards.length}</b>
        </span>
        {cards.map((c) => (
          <button key={c.id} className="assigned-chip" onClick={() => openCard(c.id)} title={where(c.listId)}>
            <span className="assigned-chip-title">{c.title}</span>
            {c.dueDate && <DueBadge card={c} />}
          </button>
        ))}
      </div>
    )
  return (
    <>
      <h2 className="section-title">
        指派給我 <span className="section-count">{cards.length}</span>
      </h2>
      <div className="assigned-list">
        {cards.map((c) => (
          <button key={c.id} className="assigned-row" onClick={() => openCard(c.id)}>
            <span className="assigned-row-text">
              <strong>{c.title}</strong>
              <span className="muted small">{where(c.listId)}</span>
            </span>
            {c.dueDate && <DueBadge card={c} />}
          </button>
        ))}
      </div>
    </>
  )
}
