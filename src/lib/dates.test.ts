import { afterEach, describe, expect, it } from 'vitest'
import { addDays, addMonths, dueMoment, dueState, formatDue, localDate, monthGrid, parseLocalDate } from './dates'

const original = process.env.TZ
afterEach(() => {
  if (original === undefined) delete process.env.TZ
  else process.env.TZ = original
})

// Far from UTC on both sides, plus a zone with daylight saving changes.
const ZONES = ['UTC', 'Pacific/Auckland', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Europe/London']

describe.each(ZONES)('dates in %s', (zone) => {
  it('uses the local calendar day, not the UTC day', () => {
    process.env.TZ = zone
    const lateEvening = new Date(2026, 2, 5, 23, 30)
    const earlyMorning = new Date(2026, 2, 5, 0, 15)
    expect(localDate(lateEvening)).toBe('2026-03-05')
    expect(localDate(earlyMorning)).toBe('2026-03-05')
  })

  it('adds days across month ends, leap days and daylight saving changes', () => {
    process.env.TZ = zone
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    for (const start of ['2026-03-28', '2026-03-29', '2026-04-04', '2026-09-26', '2026-10-25', '2026-11-01']) {
      expect(addDays(addDays(start, 1), -1)).toBe(start)
      expect(parseLocalDate(addDays(start, 1)).getDate()).not.toBe(parseLocalDate(start).getDate())
    }
  })

  it('classifies due dates against local time', () => {
    process.env.TZ = zone
    const now = new Date(2026, 2, 5, 12, 0)
    expect(dueState(null, null, now)).toBe('none')
    expect(dueState('2026-03-04', null, now)).toBe('overdue')
    expect(dueState('2026-03-05', null, now)).toBe('today')
    expect(dueState('2026-03-05', '09:00', now)).toBe('overdue')
    expect(dueState('2026-03-05', '18:00', now)).toBe('today')
    expect(dueState('2026-03-06', null, now)).toBe('tomorrow')
    expect(dueState('2026-03-09', null, now)).toBe('upcoming')
    expect(formatDue('2026-03-05', '18:00', now)).toBe('Today, 18:00')
    expect(formatDue('2026-03-06', null, now)).toBe('Tomorrow')
  })

  it('builds a Monday first six week grid', () => {
    process.env.TZ = zone
    const grid = monthGrid(2026, 2) // March 2026 starts on a Sunday
    expect(grid).toHaveLength(42)
    expect(grid[0].date).toBe('2026-02-23')
    expect(grid.filter((d) => d.inMonth)).toHaveLength(31)
    expect(grid[6].date).toBe('2026-03-01')
    expect(new Set(grid.map((d) => d.date)).size).toBe(42)
  })

  it('works out the moment a timed task is due', () => {
    process.env.TZ = zone
    const m = dueMoment('2026-03-05', '18:30')!
    expect([m.getFullYear(), m.getMonth(), m.getDate(), m.getHours(), m.getMinutes()]).toEqual([2026, 2, 5, 18, 30])
    expect(dueMoment('2026-03-05', null)).toBeNull()
  })
})

describe('months', () => {
  it('moves between months and years', () => {
    expect(addMonths(2026, 11, 1)).toEqual({ year: 2027, month: 0 })
    expect(addMonths(2026, 0, -1)).toEqual({ year: 2025, month: 11 })
  })
})
