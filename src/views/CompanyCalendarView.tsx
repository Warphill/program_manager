import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, MapPin, Palette, SquareKanban } from 'lucide-react'
import { loadCompanyCalendar, loadCompanyKey, missingTable } from '../companyCalendar'
import type { CompanySnapshot } from '../companyCalendar'
import { eventsByDay, monthDays } from '../companyEvents'
import type { CompanyEvent } from '../companyEvents'
import type { CalendarCard } from './companyCards'

/** Colors to pick from; '' = the default (theme accent for events, each card's own color for cards). */
const SWATCHES = ['', '#2563eb', '#0891b2', '#0d9488', '#16a34a', '#ca8a04', '#ea580c', '#dc2626', '#db2777', '#7c3aed', '#475569']

function Swatches({ label, value, defaultLabel, onPick }: { label: string; value: string; defaultLabel: string; onPick: (c: string) => void }) {
  return (
    <div className="company-swatches" role="radiogroup" aria-label={label}>
      <span className="small">{label}</span>
      {SWATCHES.map((c) => (
        <button
          key={c || 'default'}
          role="radio"
          aria-checked={value === c}
          className={'company-swatch' + (c ? '' : ' default') + (value === c ? ' on' : '')}
          style={c ? { background: c } : undefined}
          title={c ? c : defaultLabel}
          aria-label={c ? c : defaultLabel}
          onClick={() => onPick(c)}
        >
          {c ? '' : 'A'}
        </button>
      ))}
    </div>
  )
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}


function ago(iso: string, now: number): string {
  const mins = Math.max(0, Math.round((now - Date.parse(iso)) / 60000))
  if (mins < 60) return `${mins} 分鐘前`
  if (mins < 48 * 60) return `${Math.round(mins / 60)} 小時前`
  return `${Math.round(mins / 1440)} 天前`
}

type Loaded = CompanySnapshot & { readAt: number; chosen: string[] | null; connected: boolean }

/** 擴充分頁 › 公司行事曆: one month of the company calendar as a calendar grid, read-only, as last sent by the iPhone. */
export function CompanyCalendarView({
  userId,
  hidden,
  onSetup,
  cards,
  openCard,
  reloads,
  colors,
  onColors,
}: {
  userId: string
  hidden: boolean
  onSetup: () => void
  /** Mothership cards with a date, shown on the same grid (display only; nothing goes to the company calendar). */
  cards: CalendarCard[]
  openCard: (id: string) => void
  /** Bumped by the top bar's reload button. */
  reloads: number
  /** The person's color choices (saved with their settings). */
  colors: { eventColor?: string; cardColor?: string }
  onColors: (patch: { eventColor?: string; cardColor?: string }) => void
}) {
  const [colorsOpen, setColorsOpen] = useState(false)
  const eventColor = colors.eventColor ?? ''
  const cardColor = colors.cardColor ?? ''
  const [showCards, setShowCards] = useState(true)
  const [offset, setOffset] = useState(0) // months from this month
  const [snap, setSnap] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const fetchNow = useCallback(
    () =>
      Promise.all([loadCompanyCalendar(userId), loadCompanyKey(userId)]).then(
        ([s, k]) => {
          setSnap({ ...s, readAt: Date.now(), chosen: k?.calendars ?? null, connected: !!k })
          setError('')
        },
        (e) => setError(missingTable(e) ? '還差一步：到 Supabase 的 SQL Editor 執行 repo 裡的 supabase/company-calendar.sql。' : `讀不到公司行事曆：${(e as { message?: string }).message ?? e}`),
      ),
    [userId],
  )
  // Read again each time the tab is shown (and on the top bar's reload), so it picks up what the phone sent.
  useEffect(() => {
    if (!hidden) void fetchNow()
  }, [hidden, fetchNow, reloads])

  const now = snap ? new Date(snap.readAt) : null
  const today = now ? ymd(now) : ''
  const shown = now ? monthDays(now, offset) : null
  const days = shown?.days ?? []
  const monthKey = shown ? `${shown.year}-${String(shown.month).padStart(2, '0')}` : ''
  // The phone sends the next 300 events; say so when the month shown goes past the last one.
  const lastSent = snap?.events.reduce((m, e) => (e.date > m ? e.date : m), '') ?? ''
  const pastSent = !!lastSent && days.length > 0 && `${monthKey}-01` > lastSent
  const byDay = new Map<string, CompanyEvent[]>()
  if (snap && days.length) for (const d of eventsByDay(snap.events, days[0], days.length)) byDay.set(d.date, d.events)
  const cardsByDay = new Map<string, CalendarCard[]>()
  if (showCards)
    for (const c of cards) {
      const list = cardsByDay.get(c.date)
      if (list) list.push(c)
      else cardsByDay.set(c.date, [c])
    }
  for (const list of cardsByDay.values()) list.sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title))
  const stale = !!snap?.receivedAt && snap.readAt - Date.parse(snap.receivedAt) > 36 * 3600000
  // Why the calendar might be empty, most likely first.
  const hint = !snap
    ? ''
    : !snap.connected || !snap.receivedAt
      ? '還沒收到 iPhone 送來的行事曆。到設定照步驟安裝捷徑，並在捷徑 App 點一次「公司行事曆」。'
      : snap.seen.length > 0 && !(snap.chosen ?? []).some((c) => snap.seen.includes(c))
        ? `iPhone 已經送來了（${snap.seen.join('、')}），但還沒勾選哪一個是公司的行事曆，所以內容沒有存下來。按「設定」勾選後，回 iPhone 再點一次捷徑。`
        : snap.events.length === 0
          ? '勾選的行事曆裡沒有接下來的行程。如果不對，按「設定」確認勾的是公司那一個。'
          : ''

  return (
    <main className="ext-page" hidden={hidden}>
      <div className="company-cal" style={eventColor ? ({ '--co-ev': eventColor } as React.CSSProperties) : undefined}>
        {error && <p className="error-text">{error}</p>}
        {hint && (
          <div className="company-hint">
            <span>{hint}</span>
            <button className="btn small primary" onClick={onSetup}>
              去設定
            </button>
          </div>
        )}
        {stale && <p className="error-text">已經超過一天半沒有收到 iPhone 的更新，行程可能不是最新的。確認捷徑的自動化還開著。</p>}
        {shown && (
          <div className="company-month-nav">
            <button className="btn small" onClick={() => setOffset((o) => o - 1)} title="上個月" aria-label="上個月">
              <ChevronLeft size={14} />
            </button>
            <h2 className="company-month-title">
              {shown.year} 年 {shown.month} 月
            </h2>
            <button className="btn small" onClick={() => setOffset((o) => o + 1)} title="下個月" aria-label="下個月">
              <ChevronRight size={14} />
            </button>
            {offset !== 0 && (
              <button className="btn small" onClick={() => setOffset(0)}>
                回到這個月
              </button>
            )}
            <span className="spacer" />
            {snap?.receivedAt && <span className="muted small">iPhone {ago(snap.receivedAt, snap.readAt)}送來</span>}
            <label className="company-toggle" title="把 Mothership 裡有日期的卡片也放在格子上（只顯示，不會寫進公司行事曆）">
              <input type="checkbox" checked={showCards} onChange={(e) => setShowCards(e.target.checked)} />
              <span>顯示我的卡片</span>
            </label>
            <button className={'btn small' + (colorsOpen ? ' active' : '')} onClick={() => setColorsOpen((o) => !o)} title="自訂顏色" aria-expanded={colorsOpen}>
              <Palette size={14} /> 顏色
            </button>
          </div>
        )}
        {colorsOpen && (
          <div className="company-colors">
            <Swatches label="公司行程" value={eventColor} defaultLabel="跟著主題色" onPick={(c) => onColors({ eventColor: c })} />
            <Swatches label="我的卡片" value={cardColor} defaultLabel="用每張卡片自己的顏色" onPick={(c) => onColors({ cardColor: c })} />
          </div>
        )}
        {pastSent && <p className="muted small">iPhone 每次送來接下來 300 筆行程，目前最遠到 {lastSent.slice(5).replace('-', '/')}，之後的還沒送來。</p>}
        {days.length > 0 && (
          <div className="company-grid" role="grid" aria-label={`公司行事曆，${shown?.year} 年 ${shown?.month} 月`}>
            {WEEKDAYS.map((w) => (
              <div key={w} className="company-grid-head" role="columnheader">
                {w}
              </div>
            ))}
            {days.map((d) => {
              const evs = byDay.get(d) ?? []
              const cs = cardsByDay.get(d) ?? []
              const [, m, dd] = d.split('-').map(Number)
              return (
                <div key={d} role="gridcell" className={'company-cell' + (d === today ? ' today' : '') + (d < today ? ' past' : '') + (d.startsWith(monthKey) ? '' : ' other-month') + (evs.length || cs.length ? '' : ' empty')}>
                  <div className="company-date">
                    <span className="company-num">{d.startsWith(monthKey) ? dd : `${m}/${dd}`}</span>
                    {d === today && <span className="company-today-tag">今天</span>}
                    <span className="company-dow">（{WEEKDAYS[new Date(d + 'T00:00:00').getDay()]}）</span>
                  </div>
                  {evs.map((e, i) => (
                    <div key={i} className={'company-event' + (e.time ? '' : ' all-day')} title={[e.time ?? '整天', e.title, e.location].filter(Boolean).join(' · ')}>
                      {e.time && <span className="company-time">{e.time.split('–')[0]}</span>}
                      <span className="company-what">{e.title}</span>
                      {e.location && (
                        <span className="company-loc">
                          <MapPin size={10} /> {e.location}
                        </span>
                      )}
                    </div>
                  ))}
                  {cs.map((c) => (
                    <button
                      key={c.id}
                      className={'company-card' + (c.completed ? ' done' : '')}
                      style={cardColor || c.color ? ({ '--card-c': cardColor || c.color } as React.CSSProperties) : undefined}
                      title={`卡片：${c.title}${c.board ? `（${c.board}）` : ''}，按一下打開`}
                      onClick={() => openCard(c.id)}
                    >
                      <SquareKanban size={10} />
                      {c.time && <span className="company-time">{c.time.split('–')[0]}</span>}
                      <span className="company-what">{c.title}</span>
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
        )}
        <p className="muted small company-legend">
          <span className="company-event">公司行程</span>
          {showCards && (
            <span className="company-card">
              <SquareKanban size={10} /> 我的卡片
            </span>
          )}
          唯讀：公司行程不會變成卡片，卡片也不會寫進公司行事曆。
        </p>
      </div>
    </main>
  )
}
