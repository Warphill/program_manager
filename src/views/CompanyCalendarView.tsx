import { useCallback, useEffect, useState } from 'react'
import { Building2, MapPin, RefreshCw } from 'lucide-react'
import { loadCompanyCalendar, missingTable } from '../companyCalendar'
import type { CompanySnapshot } from '../companyCalendar'
import { eventsByDay } from '../companyEvents'

const DAYS = 21
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

function localToday(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function dayLabel(date: string, today: string): string {
  const d = new Date(date + 'T00:00:00')
  const base = `${d.getMonth() + 1}/${d.getDate()}（${WEEKDAYS[d.getDay()]}）`
  const diff = Math.round((d.getTime() - new Date(today + 'T00:00:00').getTime()) / 86400000)
  return diff === 0 ? `今天 ${base}` : diff === 1 ? `明天 ${base}` : base
}

function ago(iso: string, now: number): string {
  const mins = Math.max(0, Math.round((now - Date.parse(iso)) / 60000))
  if (mins < 60) return `${mins} 分鐘前`
  if (mins < 48 * 60) return `${Math.round(mins / 60)} 小時前`
  return `${Math.round(mins / 1440)} 天前`
}

/** 擴充分頁 › 公司行事曆: the next three weeks of the company calendar, read-only, as last sent by the iPhone. */
export function CompanyCalendarView({ userId, hidden }: { userId: string; hidden: boolean }) {
  /** The snapshot and when it was read (for "updated N hours ago"). */
  const [snap, setSnap] = useState<(CompanySnapshot & { readAt: number }) | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const fetchNow = useCallback(
    () =>
      loadCompanyCalendar(userId).then(
        (s) => {
          setSnap({ ...s, readAt: Date.now() })
          setError('')
        },
        (e) => setError(missingTable(e) ? '還差一步：到 Supabase 的 SQL Editor 執行 repo 裡的 supabase/company-calendar.sql。' : `讀不到公司行事曆：${(e as { message?: string }).message ?? e}`),
      ),
    [userId],
  )
  const reload = () => {
    setBusy(true)
    void fetchNow().finally(() => setBusy(false))
  }
  // Read again each time the tab is shown, so it picks up what the phone sent in the meantime.
  useEffect(() => {
    if (!hidden) void fetchNow()
  }, [hidden, fetchNow])

  const today = localToday()
  const days = snap ? eventsByDay(snap.events, today, DAYS) : []
  const stale = !!snap?.receivedAt && snap.readAt - Date.parse(snap.receivedAt) > 36 * 3600000
  return (
    <main className="ext-page" hidden={hidden}>
      <div className="ext-bar">
        <span className="ext-title">
          <Building2 size={18} /> 公司行事曆
        </span>
        <span className="ext-host">{snap?.receivedAt ? `手機 ${ago(snap.receivedAt, snap.readAt)}更新` : ''}</span>
        <span className="spacer" />
        <button className="btn" disabled={busy} onClick={reload} title="重新讀取">
          <RefreshCw size={14} /> <span className="btn-label">重新讀取</span>
        </button>
      </div>
      <div className="company-cal">
        {error && <p className="error-text">{error}</p>}
        {snap && !snap.receivedAt && !error && (
          <p className="muted">還沒收到手機送來的行事曆。到「設定 → 擴充分頁 → 公司行事曆」照步驟設定 iPhone 捷徑。</p>
        )}
        {stale && <p className="error-text">已經超過一天半沒有收到手機的更新，行程可能不是最新的。確認 iPhone 捷徑的自動化還開著。</p>}
        {snap?.receivedAt && days.length === 0 && <p className="muted">接下來 {DAYS} 天沒有行程。</p>}
        {days.map((d) => (
          <section key={d.date} className={'company-day' + (d.date === today ? ' today' : '')}>
            <h4>{dayLabel(d.date, today)}</h4>
            <ul>
              {d.events.map((e, i) => (
                <li key={i}>
                  <span className="company-time">{e.time ?? '整天'}</span>
                  <span className="company-what">
                    <strong>{e.title}</strong>
                    {e.location && (
                      <span className="muted small">
                        <MapPin size={12} /> {e.location}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="muted small">唯讀：這裡只顯示公司行事曆，不會寫回去，也不會變成卡片。</p>
      </div>
    </main>
  )
}
