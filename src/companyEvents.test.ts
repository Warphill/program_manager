// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eventsByDay, monthDays, parseCompanyEvents } from './companyEvents.ts'

test('timed events keep the phone\'s wall-clock time', () => {
  const [e] = parseCompanyEvents([{ title: '週會', start: '2026-12-01T09:00:00+08:00', end: '2026-12-01T10:30:00+08:00', allDay: 'false', location: '會議室 A' }])
  assert.deepEqual(e, { title: '週會', date: '2026-12-01', lastDate: '2026-12-01', time: '09:00–10:30', location: '會議室 A' })
})

test('all-day events ending at midnight cover only their own days', () => {
  const [one, two] = parseCompanyEvents([
    { title: '放假', start: '2026-12-25T00:00:00+08:00', end: '2026-12-26T00:00:00+08:00', allDay: true },
    { title: '出差', start: '2026-12-02', end: '2026-12-04T23:59:59+08:00', allDay: '是' },
  ])
  assert.equal(one.lastDate, '2026-12-25')
  assert.equal(one.time, null)
  assert.equal(two.lastDate, '2026-12-04')
})

test('rows without a start date are skipped; missing titles get a placeholder', () => {
  const evs = parseCompanyEvents([{ title: 'x' }, null, { start: '2026-12-01T08:00:00+08:00' }])
  assert.equal(evs.length, 1)
  assert.equal(evs[0].title, '（沒有標題）')
  assert.deepEqual(parseCompanyEvents('nope'), [])
})

test('days list multi-day events on each day, all-day first', () => {
  const evs = parseCompanyEvents([
    { title: '會議', start: '2026-12-03T14:00:00+08:00', end: '2026-12-03T15:00:00+08:00' },
    { title: '出差', start: '2026-12-02', end: '2026-12-04', allDay: true },
  ])
  const days = eventsByDay(evs, '2026-12-01', 7)
  assert.deepEqual(days.map((d) => d.date), ['2026-12-02', '2026-12-03'])
  assert.deepEqual(days[1].events.map((e) => e.title), ['出差', '會議'])
})

test('month view covers whole weeks of the month', () => {
  const dec = monthDays(new Date(2026, 10, 30), 1) // December 2026 starts on a Tuesday, ends on a Thursday
  assert.equal(dec.year, 2026)
  assert.equal(dec.month, 12)
  assert.equal(dec.days[0], '2026-11-29')
  assert.equal(dec.days.at(-1), '2027-01-02')
  assert.equal(dec.days.length, 35)
  const feb = monthDays(new Date(2026, 0, 15), -11) // February 2025: 28 days from Saturday, so 5 weeks
  assert.equal(feb.month, 2)
  assert.equal(feb.year, 2025)
  assert.equal(feb.days[0], '2025-01-26')
  assert.equal(feb.days.length, 35)
})
