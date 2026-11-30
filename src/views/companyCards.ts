import type { AppState } from '../types'
import { cardBoard } from '../store'

/** A Mothership card shown on the company calendar grid (on its due date, or its start date if it has no due date). */
export interface CalendarCard {
  id: string
  title: string
  date: string
  time: string | null
  board: string
  color: string | null
  completed: boolean
}

/** Every card with a date, except archived ones. */
export function datedCards(s: AppState): CalendarCard[] {
  const out: CalendarCard[] = []
  const lists = Object.values(s.lists)
  const listOf = new Map<string, string>()
  for (const l of lists) for (const id of l.cardIds) listOf.set(id, l.id)
  for (const c of Object.values(s.cards)) {
    const date = c.dueDate ?? c.startDate
    if (!date || c.archived || !listOf.has(c.id)) continue
    const board = cardBoard(s, c)
    out.push({ id: c.id, title: c.title, date, time: c.time ?? null, board: board?.title ?? '', color: c.cover ?? null, completed: c.completed })
  }
  return out
}
