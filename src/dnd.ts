import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppState, Card, Filter, ID } from './types'
import type { Action } from './store'
import { doneDate, isSharedCard, matchesFilter, projectOfList, today } from './store'

/** `height` is the dragged card's height, so its placeholder takes exactly its room. */
/** `from`: the list the card was picked up from. */
export type Drag = { kind: 'card'; id: ID; height?: number; from?: ID } | { kind: 'list'; id: ID } | null
export interface DropTarget {
  listId: ID
  /** Card slot in the list's visible cards; -1 when a list is dragged over this list. */
  index: number
}

/** Drag state shared by every list on screen, so cards and lists can move between sections. */
export function useDnd() {
  const [drag, setDrag] = useState<Drag>(null)
  const [dropTarget, setTarget] = useState<DropTarget | null>(null)
  const [landed, setLanded] = useState<ID | null>(null)
  const current = useRef<DropTarget | null>(null)
  // dragover fires many times a second; only re-render when the slot actually changes.
  const setDropTarget = useCallback((t: DropTarget | null) => {
    const c = current.current
    if (c === t || (c && t && c.listId === t.listId && c.index === t.index)) return
    current.current = t
    setTarget(t)
  }, [])
  const endDrag = useCallback(() => {
    setDrag(null)
    current.current = null
    setTarget(null)
  }, [])
  useEffect(() => {
    if (!landed) return
    const t = setTimeout(() => setLanded(null), 450)
    return () => clearTimeout(t)
  }, [landed])
  return { drag, setDrag, dropTarget, setDropTarget, endDrag, landed, setLanded }
}
export type Dnd = ReturnType<typeof useDnd>

/** Shared cards pinned to a top list (see List.pins) that still exist in their project. */
function pinned(state: AppState, listId: ID): { card: Card; before: ID | null }[] {
  return (state.lists[listId].pins ?? [])
    .map((p) => ({ card: state.cards[p.id], before: p.before }))
    .filter((p) => p.card && !p.card.archived && state.lists[p.card.listId]?.cardIds.includes(p.card.id) && isSharedCard(state, p.card))
}

/** Open cards shown in a list; done cards move to the list's collapsed 已完成 section. Top lists also show their pinned shared cards. */
/**
 * Shared cards this user moved up to a top list. They still sit in their project for everyone else, but for
 * this user they only show on top, just like an own card that was moved up.
 */
function pinnedIds(state: AppState): Set<ID> {
  const out = new Set<ID>()
  for (const l of state.boards[state.focusBoardId]?.listIds ?? []) for (const p of state.lists[l]?.pins ?? []) out.add(p.id)
  return out
}

export function visibleCards(state: AppState, listId: ID, filter: Filter): Card[] {
  const up = pinnedIds(state)
  const own = state.lists[listId].cardIds
    .map((id) => state.cards[id])
    .filter((c) => !c.archived && !c.completed && !up.has(c.id) && matchesFilter(c, filter))
  const pins = pinned(state, listId)
  if (!pins.length) return own
  // Each pinned card goes before the card it was dropped in front of (or at the end, when that one is gone).
  const all = own.map((c) => c.id)
  for (const p of pins) {
    const at = p.before ? all.indexOf(p.before) : -1
    if (at >= 0) all.splice(at, 0, p.card.id)
    else all.push(p.card.id)
  }
  const shown = new Set(pins.filter((p) => !p.card.completed && matchesFilter(p.card, filter)).map((p) => p.card.id))
  const ownIds = new Set(own.map((c) => c.id))
  return all.filter((id) => ownIds.has(id) || shown.has(id)).map((id) => state.cards[id])
}

export function doneCards(state: AppState, listId: ID, filter: Filter): Card[] {
  return allDone(state, listId, filter).filter(shownThisYear(state, listId))
}

/** Done cards of a top list finished before this year: kept (年度回顧 still counts them) but no longer listed. */
export function olderDoneCount(state: AppState, listId: ID, filter: Filter): number {
  const shown = shownThisYear(state, listId)
  return allDone(state, listId, filter).filter((c) => !shown(c)).length
}

function allDone(state: AppState, listId: ID, filter: Filter): Card[] {
  const up = pinnedIds(state)
  const own = state.lists[listId].cardIds
    .map((id) => state.cards[id])
    .filter((c) => !c.archived && c.completed && !up.has(c.id) && matchesFilter(c, filter))
  return [...own, ...pinned(state, listId).map((p) => p.card).filter((c) => c.completed && matchesFilter(c, filter))]
}

/** The top lists (雙層模式) start each year with an empty 已完成 pile; project lists keep every done card. */
function shownThisYear(state: AppState, listId: ID): (c: Card) => boolean {
  if (!state.boards[state.focusBoardId]?.listIds.includes(listId)) return () => true
  const year = today().slice(0, 4)
  return (c) => doneDate(c).date.slice(0, 4) >= year
}

/** Drop the dragged card at the current drop target, mapping the visible index back to the full list. */
export function dropCard(state: AppState, filter: Filter, dnd: Dnd, dispatch: (a: Action) => void) {
  const { drag, dropTarget } = dnd
  if (drag?.kind !== 'card' || !dropTarget) return
  const card = state.cards[drag.id]
  if (!card) return
  const visible = visibleCards(state, dropTarget.listId, filter).map((c) => c.id)
  const after = visible.slice(dropTarget.index).filter((id) => id !== drag.id)
  const ownIds = state.lists[dropTarget.listId].cardIds
  // A shared project's card dropped on a top list: shown there for this user, it stays in its project.
  if (isSharedCard(state, card) && state.boards[state.focusBoardId]?.listIds.includes(dropTarget.listId)) {
    dispatch({ type: 'pinCard', cardId: drag.id, listId: dropTarget.listId, before: after[0] ?? null })
    dnd.setLanded(drag.id)
    return
  }
  // Pinned shared cards aren't part of the list itself; place the card before the next card that is.
  const anchor = after.find((id) => ownIds.includes(id))
  const rest = ownIds.filter((c) => c !== drag.id)
  dispatch({ type: 'moveCard', cardId: drag.id, toListId: dropTarget.listId, toIndex: anchor ? rest.indexOf(anchor) : Infinity })
  // A pinned shared card dragged from the top back down into its project: no longer shown on top.
  if (drag.from && drag.from !== card.listId && isSharedCard(state, card) && projectOfList(state, dropTarget.listId) === projectOfList(state, card.listId))
    dispatch({ type: 'unpinCard', cardId: drag.id })
  dnd.setLanded(drag.id)
}

/**
 * While anything is dragged, scrolls the scrollable areas under the pointer (the board, a list's
 * cards, split mode's rows) when the pointer nears their edges, faster the closer it gets. Runs on
 * animation frames so it stays smooth even when dragover events come in slowly (touch polyfill).
 */
export function installDragAutoScroll() {
  const MAX = 16
  let x = 0
  let y = 0
  let raf = 0
  // Narrower on phones, where a wide zone would scroll away whenever a card nears the next list.
  const edge = () => Math.min(64, Math.max(32, window.innerWidth * 0.1))
  const speed = (dist: number) => {
    const e = edge()
    return dist < e ? Math.ceil(((e - Math.max(dist, 0)) / e) ** 2 * MAX) : 0
  }
  const tick = () => {
    let el = document.elementFromPoint(x, y) as HTMLElement | null
    let doneX = false
    let doneY = false
    for (; el && el !== document.body && !(doneX && doneY); el = el.parentElement) {
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      if (!doneX && el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(cs.overflowX)) {
        const dx = speed(x - r.left) ? -speed(x - r.left) : speed(r.right - x)
        if (dx) el.scrollLeft += dx
        doneX = true
      }
      if (!doneY && el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(cs.overflowY)) {
        const dy = speed(y - r.top) ? -speed(y - r.top) : speed(r.bottom - y)
        if (dy) el.scrollTop += dy
        doneY = true
      }
    }
    raf = requestAnimationFrame(tick)
  }
  const stop = () => {
    cancelAnimationFrame(raf)
    raf = 0
  }
  document.addEventListener('dragover', (e) => {
    x = e.clientX
    y = e.clientY
    if (!raf) raf = requestAnimationFrame(tick)
  })
  document.addEventListener('dragend', stop)
  document.addEventListener('drop', stop)
}
