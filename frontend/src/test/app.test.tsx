import { describe, expect, it } from 'vitest'
import { addDays, parseYmd, startOfWeek, todayIn, utcIsoToZoned, ymd, zonedToUtcIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'

describe('date helpers (timezone safety)', () => {
  it('computes "today" in the configured timezone, not the browser one', () => {
    const instant = new Date('2030-01-01T23:30:00Z')
    expect(todayIn('UTC', instant)).toBe('2030-01-01')
    expect(todayIn('Asia/Karachi', instant)).toBe('2030-01-02') // UTC+5
    expect(todayIn('America/Los_Angeles', instant)).toBe('2030-01-01')
  })
  it('round-trips a reminder through a timezone', () => {
    const iso = zonedToUtcIso('2030-06-15', '09:30', 'Asia/Karachi')
    expect(iso).toBe('2030-06-15T04:30:00.000Z')
    expect(utcIsoToZoned(iso, 'Asia/Karachi')).toEqual({ date: '2030-06-15', time: '09:30' })
  })
  it('handles DST correctly', () => {
    expect(zonedToUtcIso('2030-01-15', '09:00', 'America/New_York')).toBe('2030-01-15T14:00:00.000Z')
    expect(zonedToUtcIso('2030-07-15', '09:00', 'America/New_York')).toBe('2030-07-15T13:00:00.000Z')
  })
  it('adds days and finds week start without shifting dates', () => {
    expect(addDays('2030-01-31', 1)).toBe('2030-02-01')
    expect(addDays('2030-03-01', -1)).toBe('2030-02-28')
    expect(startOfWeek('2030-01-10')).toBe('2030-01-07') // Thursday -> Monday
    expect(ymd(parseYmd('2030-12-31'))).toBe('2030-12-31')
  })
})

describe('error messages', () => {
  it('maps Firebase auth and Firestore codes', () => {
    expect(errorMessage({ code: 'auth/invalid-credential' })).toBe('Incorrect email or password.')
    expect(errorMessage({ code: 'auth/email-already-in-use' })).toMatch(/already exists/)
    expect(errorMessage({ code: 'permission-denied' })).toMatch(/permission/i)
    expect(errorMessage({ code: 'unavailable' })).toMatch(/cannot reach the server/i)
  })
  it('passes through our own validation messages but hides raw SDK text', () => {
    expect(errorMessage(new Error('Enter a task title.'))).toBe('Enter a task title.')
    expect(errorMessage({ code: 'weird/unknown', message: 'Firebase: Error (weird)' })).toMatch(/something went wrong/i)
  })
})
