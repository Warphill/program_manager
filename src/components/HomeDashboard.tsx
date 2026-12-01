import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Activity, AlarmClock, Building2, ChevronDown, ChevronRight, FileText, GripVertical, History, Inbox, Plus, Rows2, UserRound, Users } from 'lucide-react'
import type { AppState, Card, CardAttachment, ID } from '../types'
import type { Action } from '../store'
import { addDays, assignedCards, cardBoard, doneDate, formatDate, isSharedCard, today, uid } from '../store'
import { useMembersContext, useProjectsContext } from '../projects'
import { loadCompanyCalendar } from '../companyCalendar'
import { eventsByDay } from '../companyEvents'
import type { CompanyEvent } from '../companyEvents'
import { grabitFiles, grabitShare, useGrabit } from '../grabit'
import type { GrabitFile } from '../grabit'
import { Avatar } from './common'

/** Default order: the way into 雙層模式 first, then what needs doing, then the rest. */
const PANEL_IDS = ['split', 'due', 'company', 'assigned', 'grabit', 'projects', 'review'] as const
type PanelId = (typeof PANEL_IDS)[number]

/** The person's saved order; a panel added since (not in it) goes in at its default place. */
const panelOrder = (saved?: string[]): PanelId[] => {
  const order = [...new Set((saved ?? []).filter((id): id is PanelId => (PANEL_IDS as readonly string[]).includes(id)))]
  PANEL_IDS.forEach((id, i) => {
    if (!order.includes(id)) order.splice(Math.min(i, order.length), 0, id)
  })
  return order
}

/** Lets each panel fold itself and start a drag from its handle. */
const PanelCtx = createContext<{
  collapsed: Set<string>
  toggle: (id: PanelId) => void
  dragging: PanelId | null
  startDrag: (id: PanelId, e: React.PointerEvent) => void
} | null>(null)

/**
 * Home page panels: what's due, today's company events, cards newly assigned to me, shared projects with what
 * colleagues did lately, and files just received in Grabit (one tap turns one into a card).
 * Each person drags them into their own order (by the handle, mouse or finger) and folds the ones they don't need.
 */
export function HomeDashboard({
  state,
  dispatch,
  openCard,
  openBoard,
  openReview,
  companyOn,
}: {
  state: AppState
  dispatch: (a: Action) => void
  openCard: (id: ID) => void
  openBoard: (id: ID) => void
  openReview: () => void
  /** The company calendar tab is on (signed in, self-hosted site). */
  companyOn: boolean
}) {
  const { me } = useProjectsContext()
  const saved = panelOrder(state.home?.order)
  const collapsed = new Set(state.home?.collapsed ?? [])
  // While dragging, the order lives here and is saved once on release.
  const [live, setLive] = useState<PanelId[] | null>(null)
  const [dragging, setDragging] = useState<PanelId | null>(null)
  const order = live ?? saved
  const save = (o: PanelId[], c: Set<string>) => dispatch({ type: 'setHome', home: { order: o, collapsed: [...c] } })

  const ctx = {
    collapsed,
    dragging,
    toggle: (id: PanelId) => {
      const c = new Set(collapsed)
      if (c.has(id)) c.delete(id)
      else c.add(id)
      save(order, c)
    },
    startDrag: (id: PanelId, e: React.PointerEvent) => {
      if (e.button !== 0) return
      e.preventDefault()
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      setDragging(id)
      setLive(order)
    },
  }
  const move = (e: React.PointerEvent) => {
    if (!dragging || !live) return
    const over = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-panel]')
    const target = over?.dataset.panel as PanelId | undefined
    if (!target || target === dragging) return
    const next = live.filter((id) => id !== dragging)
    const at = next.indexOf(target)
    // Past the target's middle → after it; otherwise before it.
    const r = over!.getBoundingClientRect()
    const after = live.indexOf(dragging) < live.indexOf(target) ? e.clientY > r.top + r.height / 3 : e.clientY > r.top + (r.height * 2) / 3
    next.splice(after ? at + 1 : at, 0, dragging)
    if (next.join() !== live.join()) setLive(next)
  }
  const drop = () => {
    if (!dragging) return
    if (live && live.join() !== saved.join()) save(live, collapsed)
    setDragging(null)
    setLive(null)
  }

  const panels: Record<PanelId, ReactNode> = {
    split: <SplitPanel state={state} open={() => openBoard(state.focusBoardId)} />,
    review: <ReviewPanel state={state} open={openReview} />,
    due: <DuePanel state={state} me={me} openCard={openCard} />,
    company: companyOn && me ? <CompanyTodayPanel userId={me} /> : null,
    assigned: me ? <AssignedPanel state={state} me={me} openCard={openCard} /> : null,
    projects: <ProjectsPanel state={state} me={me} openBoard={openBoard} />,
    grabit: <GrabitPanel state={state} dispatch={dispatch} openCard={openCard} />,
  }
  return (
    <PanelCtx.Provider value={ctx}>
      <div className={'home-panels' + (dragging ? ' dragging' : '')} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}>
        {order.map((id) => (
          <PanelSlot key={id} id={id}>
            {panels[id]}
          </PanelSlot>
        ))}
      </div>
    </PanelCtx.Provider>
  )
}

const SlotCtx = createContext<PanelId>('due')
const PanelSlot = ({ id, children }: { id: PanelId; children: ReactNode }) => <SlotCtx.Provider value={id}>{children}</SlotCtx.Provider>

function Panel({
  icon,
  title,
  count,
  children,
  more,
}: {
  icon: ReactNode
  title: string
  count?: number
  children: ReactNode
  /** A link at the bottom, e.g. 打開雙層模式. */
  more?: { label: ReactNode; onClick: () => void }
}) {
  const id = useContext(SlotCtx)
  const ctx = useContext(PanelCtx)!
  const folded = ctx.collapsed.has(id)
  return (
    <section className={'home-panel' + (folded ? ' folded' : '') + (ctx.dragging === id ? ' lifted' : '')} data-panel={id}>
      <h3 className="home-panel-title">
        <button className="home-panel-fold" onClick={() => ctx.toggle(id)} aria-expanded={!folded} title={folded ? '展開' : '收合'}>
          {folded ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
          {icon} {title} {count ? <span className="section-count">{count}</span> : null}
        </button>
        <span className="home-panel-grip" role="button" aria-label="拖拉調整順序" title="拖拉調整順序" onPointerDown={(e) => ctx.startDrag(id, e)}>
          <GripVertical size={16} />
        </span>
      </h3>
      {!folded && children}
      {!folded && more && (
        <button className="home-panel-more" onClick={more.onClick}>
          {more.label} <ChevronRight size={14} />
        </button>
      )}
    </section>
  )
}

/** 雙層模式: the top lists and how many open cards each holds. */
function SplitPanel({ state, open }: { state: AppState; open: () => void }) {
  const lists = state.boards[state.focusBoardId].listIds.map((id) => {
    const l = state.lists[id]
    return { id, title: l.title, color: l.color, count: l.cardIds.filter((c) => !state.cards[c]?.archived && !state.cards[c]?.completed).length }
  })
  const total = lists.reduce((n, l) => n + l.count, 0)
  return (
    <Panel icon={<Rows2 size={16} />} title="雙層模式" count={total} more={{ label: '打開雙層模式', onClick: open }}>
      <div className="home-split">
        {lists.map((l) => (
          <button key={l.id} className="home-split-list" style={{ '--c': l.color ?? 'var(--accent)' } as React.CSSProperties} onClick={open}>
            <i />
            <span>{l.title}</span>
            <b>{l.count}</b>
          </button>
        ))}
      </div>
    </Panel>
  )
}

/** 年度回顧: cards finished each month this year. */
function ReviewPanel({ state, open }: { state: AppState; open: () => void }) {
  const [{ year, month }] = useState(() => ({ year: String(new Date().getFullYear()), month: new Date().getMonth() }))
  const monthly = Array.from({ length: 12 }, () => 0)
  for (const c of Object.values(state.cards)) {
    if (!c.completed) continue
    const d = doneDate(c).date
    if (d.startsWith(year)) monthly[Number(d.slice(5, 7)) - 1]++
  }
  const peak = Math.max(...monthly)
  const total = monthly.reduce((a, b) => a + b, 0)
  return (
    <Panel icon={<History size={16} />} title="年度回顧" more={{ label: `今年完成 ${total} 張，看回顧`, onClick: open }}>
      <div className="home-bars" aria-label={`今年每個月完成的卡片：${monthly.join('、')}`}>
        {monthly.map((n, i) => (
          <span key={i} className={i === month ? 'now' : ''} title={`${i + 1} 月：${n} 張`}>
            <i style={{ height: `${peak ? Math.max(6, (n / peak) * 100) : 6}%`, opacity: n ? 1 : 0.35 }} />
            <small>{i + 1}</small>
          </span>
        ))}
      </div>
    </Panel>
  )
}

/** Where a card sits: 「急件」 for a top list (with its project after it), else 專案 › 清單. */
const where = (state: AppState, c: Card) => {
  const list = state.lists[c.listId]?.title ?? ''
  const onTop = state.boards[state.focusBoardId]?.listIds.includes(c.listId)
  if (onTop) {
    const project = c.homeBoardId ? state.boards[c.homeBoardId]?.title : undefined
    return `上方「${list}」` + (project ? ` · ${project}` : '')
  }
  return `${cardBoard(state, c)?.title ?? ''} › ${list}`
}

function CardRow({ state, card, openCard, note, dot }: { state: AppState; card: Card; openCard: (id: ID) => void; note?: ReactNode; dot?: boolean }) {
  return (
    <button className="home-row" onClick={() => openCard(card.id)}>
      {dot && <span className="new-dot" aria-label="新指派給你" />}
      <span className="home-row-main">
        <span className="home-row-title">{card.title}</span>
        <span className="home-row-sub">{where(state, card)}</span>
      </span>
      {note}
    </button>
  )
}

const MAX = 6

/** 1. 逾期、今天、這週到期 (own cards, and shared ones assigned to me). */
function DuePanel({ state, me, openCard }: { state: AppState; me: ID | null; openCard: (id: ID) => void }) {
  const t = today()
  const week = addDays(t, 7)
  const mine = (c: Card) => !isSharedCard(state, c) || (!!me && c.memberIds.includes(me))
  const listed = new Set(Object.values(state.lists).flatMap((l) => l.cardIds))
  const cards = Object.values(state.cards)
    .filter((c) => listed.has(c.id) && !c.completed && !c.archived && c.dueDate && c.dueDate <= week && mine(c))
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))
  const overdue = cards.filter((c) => c.dueDate! < t)
  const groups: [string, Card[], string][] = [
    ['已逾期', overdue, 'overdue'],
    ['今天', cards.filter((c) => c.dueDate === t), 'today'],
    ['這週', cards.filter((c) => c.dueDate! > t), ''],
  ]
  return (
    <Panel icon={<AlarmClock size={16} />} title="到期提醒" count={cards.length}>
      {cards.length === 0 && <p className="muted small">這週沒有到期的卡片，很棒！</p>}
      {groups.map(([name, list, cls]) =>
        list.length ? (
          <div key={name} className={'home-group ' + cls}>
            <div className="home-group-title">
              {name} <b>{list.length}</b>
            </div>
            {list.slice(0, MAX).map((c) => (
              <CardRow
                key={c.id}
                state={state}
                card={c}
                openCard={openCard}
                note={<span className={'home-date ' + cls}>{formatDate(c.dueDate!)}</span>}
              />
            ))}
            {list.length > MAX && <p className="muted small">還有 {list.length - MAX} 張</p>}
          </div>
        ) : null,
      )}
    </Panel>
  )
}

/** 2. 今天（和明天）的公司行程, from the iPhone Shortcut. */
function CompanyTodayPanel({ userId }: { userId: string }) {
  const [events, setEvents] = useState<CompanyEvent[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    loadCompanyCalendar(userId).then(
      (s) => alive && setEvents(s.events),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [userId])
  if (failed) return null
  const t = today()
  const days = events ? eventsByDay(events, t, 2) : []
  const todays = days.find((d) => d.date === t)?.events ?? []
  const tomorrow = days.find((d) => d.date !== t)?.events ?? []
  return (
    <Panel icon={<Building2 size={16} />} title="今天的公司行程" count={todays.length}>
      {events === null && <p className="muted small">讀取中…</p>}
      {events && todays.length === 0 && <p className="muted small">今天沒有公司行程。</p>}
      {todays.map((e, i) => (
        <div key={i} className="home-event">
          <span className="home-event-time">{e.time ?? '整天'}</span>
          <span className="home-row-main">
            <span className="home-row-title">{e.title}</span>
            {e.location && <span className="home-row-sub">{e.location}</span>}
          </span>
        </div>
      ))}
      {tomorrow.length > 0 && <p className="muted small">明天還有 {tomorrow.length} 個行程。</p>}
    </Panel>
  )
}

/** 3. 指派給我: new ones (red dot) first. */
function AssignedPanel({ state, me, openCard }: { state: AppState; me: ID; openCard: (id: ID) => void }) {
  const fresh = new Set(state.assignedNew ?? [])
  const cards = assignedCards(state, me).sort((a, b) => Number(fresh.has(b.id)) - Number(fresh.has(a.id)))
  if (!cards.length) return null
  const unread = cards.filter((c) => fresh.has(c.id)).length
  return (
    <Panel icon={<UserRound size={16} />} title={unread ? `指派給我（${unread} 張新的）` : '指派給我'} count={cards.length}>
      {cards.slice(0, MAX).map((c) => (
        <CardRow
          key={c.id}
          state={state}
          card={c}
          openCard={openCard}
          dot={fresh.has(c.id)}
          note={c.dueDate ? <span className="home-date">{formatDate(c.dueDate)}</span> : undefined}
        />
      ))}
      {cards.length > MAX && <p className="muted small">還有 {cards.length - MAX} 張</p>}
    </Panel>
  )
}

/** 4. 共用專案進度, with what colleagues did lately. */
function ProjectsPanel({ state, me, openBoard }: { state: AppState; me: ID | null; openBoard: (id: ID) => void }) {
  const { projects } = useProjectsContext()
  const members = useMembersContext()
  const [now] = useState(Date.now)
  const shared = state.boardOrder.map((id) => state.boards[id]).filter((b) => b?.projectId)
  if (!shared.length) return null
  const t = today()
  const name = (id?: ID) => members.all.find((m) => m.id === id)?.name ?? '有人'
  const feed = state.activity.filter((a) => a.by && a.by !== me && state.boards[a.boardId]?.projectId).slice(0, 5)
  return (
    <Panel icon={<Users size={16} />} title="共用專案" count={shared.length}>
      {shared.map((b) => {
        const cards = b.listIds
          .flatMap((l) => state.lists[l]?.cardIds ?? [])
          .map((id) => state.cards[id])
          .filter((c) => c && !c.archived)
        const done = cards.filter((c) => c.completed).length
        const late = cards.filter((c) => !c.completed && c.dueDate && c.dueDate < t).length
        const pct = cards.length ? Math.round((done / cards.length) * 100) : 0
        const people = projects[b.projectId!]?.members ?? []
        return (
          <button key={b.id} className="home-project" onClick={() => openBoard(b.id)}>
            <span className="home-row-main">
              <span className="home-row-title">{b.title}</span>
              <span className="home-progress" aria-label={`完成 ${pct}%`}>
                <span style={{ width: `${pct}%`, background: b.color }} />
              </span>
              <span className="home-row-sub">
                完成 {done}/{cards.length}（{pct}%）
                {late ? <b className="home-late"> · 逾期 {late} 張</b> : null}
              </span>
            </span>
            <span className="share-avatars">
              {people.slice(0, 4).map((m) => (
                <Avatar key={m.userId} member={{ id: m.userId, name: m.name, color: m.color }} size={22} />
              ))}
            </span>
            <ChevronRight size={16} className="muted" />
          </button>
        )
      })}
      {feed.length > 0 && (
        <div className="home-feed">
          <div className="home-group-title">
            <Activity size={13} /> 同事最近做了什麼
          </div>
          {feed.map((a) => (
            <p key={a.id} className="home-feed-row">
              <b>{name(a.by)}</b> {a.text}
              <span className="muted small">
                {' '}
                · {state.boards[a.boardId]?.title} · {ago(a.at, now)}
              </span>
            </p>
          ))}
        </div>
      )}
    </Panel>
  )
}

function ago(iso: string, now: number): string {
  const min = Math.round((now - new Date(iso).getTime()) / 60000)
  if (min < 1) return '剛剛'
  if (min < 60) return `${min} 分鐘前`
  if (min < 24 * 60) return `${Math.round(min / 60)} 小時前`
  return `${Math.round(min / 60 / 24)} 天前`
}

/** 5. Grabit 最近收到的檔案: one tap makes a card in the top 待辦 list with the file attached. */
function GrabitPanel({ state, dispatch, openCard }: { state: AppState; dispatch: (a: Action) => void; openCard: (id: ID) => void }) {
  const { conn } = useGrabit()
  const [files, setFiles] = useState<GrabitFile[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<number | null>(null)
  const [next, setNext] = useState<number | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [now] = useState(Date.now)
  const newestFirst = (f: GrabitFile[]) => [...f].sort((a, b) => b.received_at.localeCompare(a.received_at))
  useEffect(() => {
    if (!conn) return
    let alive = true
    grabitFiles(conn, {}).then(
      (r) => {
        if (!alive) return
        setFiles(newestFirst(r.files))
        setNext(r.next_offset)
      },
      (e) => alive && setError((e as Error).message),
    )
    return () => {
      alive = false
    }
  }, [conn])
  if (!conn) return null
  const more = async () => {
    if (next == null || loadingMore) return
    setLoadingMore(true)
    try {
      const r = await grabitFiles(conn, { offset: next })
      setFiles((f) => {
        const seen = new Set((f ?? []).map((x) => x.id))
        return newestFirst([...(f ?? []), ...r.files.filter((x) => !seen.has(x.id))])
      })
      setNext(r.next_offset)
    } catch (e) {
      setError((e as Error).message)
    }
    setLoadingMore(false)
  }
  // Which files already became (or are attached to) a card.
  const cardOf = new Map<number, ID>()
  for (const c of Object.values(state.cards)) if (!c.archived) for (const a of c.attachments ?? []) cardOf.set(a.fileId, c.id)
  const inbox =
    state.boards[state.focusBoardId].listIds.find((id) => state.lists[id]?.title.trim() === '待辦') ?? state.boards[state.focusBoardId].listIds[0]

  const toCard = async (f: GrabitFile) => {
    if (!inbox) return
    setBusy(f.id)
    const id = uid()
    const title = f.name.replace(/\.[^.]{1,6}$/, '') || f.name
    const base: CardAttachment = {
      provider: 'grabit',
      fileId: f.id,
      name: f.name,
      source: f.source_name,
      linkedAt: new Date().toISOString(),
      url: conn.url,
    }
    let attachment = base
    try {
      attachment = {
        ...base,
        share: (await grabitShare(conn, f.id, `Mothership 卡片：${title}`.slice(0, 120))).share,
      }
    } catch {
      // older Grabit without sharing: opened with the viewer's own key
    }
    const description = [`從 Grabit 收到：${f.source_name}（${formatDate(f.received_at.slice(0, 10))}）`, f.summary ?? '']
      .filter(Boolean)
      .join('\n\n')
    dispatch({
      type: 'addCard',
      listId: inbox,
      title,
      id,
      patch: { description, attachments: [attachment] },
    })
    setBusy(null)
    openCard(id)
  }

  return (
    <Panel icon={<Inbox size={16} />} title="Grabit 最近收到">
      {error && <p className="error-text">{error}</p>}
      {!error && files === null && <p className="muted small">讀取中…</p>}
      {files?.length === 0 && <p className="muted small">Grabit 裡還沒有檔案。</p>}
      {files && files.length > 0 && (
        <div
          className="home-file-list"
          onScroll={(e) => {
            const el = e.currentTarget
            if (el.scrollTop + el.clientHeight > el.scrollHeight - 40) void more()
          }}
        >
          {files.map((f) => {
            const made = cardOf.get(f.id)
            return (
              <div key={f.id} className="home-file">
                <FileText size={16} className="muted" />
                <span className="home-row-main">
                  <span className="home-row-title">{f.name}</span>
                  <span className="home-row-sub">
                    {f.source_name} · {ago(f.received_at, now)}
                  </span>
                </span>
                {made ? (
                  <button className="btn small" onClick={() => openCard(made)} title={`已經在「${where(state, state.cards[made])}」`}>
                    看卡片
                  </button>
                ) : (
                  <button className="btn small primary" disabled={busy !== null} onClick={() => void toCard(f)}>
                    <Plus size={13} /> {busy === f.id ? '建立中…' : '變成卡片'}
                  </button>
                )}
              </div>
            )
          })}
          {next != null && (
            <button className="btn small home-file-more" disabled={loadingMore} onClick={() => void more()}>
              {loadingMore ? '讀取中…' : '載入更多'}
            </button>
          )}
        </div>
      )}
      {files && files.length > 0 && <p className="muted small">按「變成卡片」會放進上方「待辦」，檔案掛在卡片上當附件。</p>}
    </Panel>
  )
}
