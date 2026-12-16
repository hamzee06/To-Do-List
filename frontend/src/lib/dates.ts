// All "today"/reminder logic uses the user's configured IANA timezone, never the browser's by accident.
const pad = (n: number) => String(n).padStart(2, '0')

export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
/** Parse 'YYYY-MM-DD' as a local calendar date (new Date('YYYY-MM-DD') would be UTC and shift days). */
export const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (s: string, n: number) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d) }

export function todayIn(tz: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

function zoneParts(ms: number, tz: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(ms))
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value)
  return { y: g('year'), mo: g('month'), d: g('day'), h: g('hour'), mi: g('minute') }
}

/** Wall-clock date+time in `tz` -> UTC ISO string. */
export function zonedToUtcIso(date: string, time: string, tz: string): string {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  let guess = wall
  for (let i = 0; i < 2; i++) { // two passes settle DST edges
    const p = zoneParts(guess, tz)
    guess += wall - Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi)
  }
  return new Date(guess).toISOString()
}

/** UTC ISO -> wall-clock {date,time} in `tz`. */
export function utcIsoToZoned(iso: string, tz: string) {
  const p = zoneParts(new Date(iso).getTime(), tz)
  return { date: `${p.y}-${pad(p.mo)}-${pad(p.d)}`, time: `${pad(p.h)}:${pad(p.mi)}` }
}

export function friendlyDate(s: string | null, today: string): string {
  if (!s) return ''
  if (s === today) return 'Today'
  if (s === addDays(today, 1)) return 'Tomorrow'
  if (s === addDays(today, -1)) return 'Yesterday'
  const d = parseYmd(s)
  const sameYear = d.getFullYear() === parseYmd(today).getFullYear()
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const startOfWeek = (s: string) => { const d = parseYmd(s); return addDays(s, -((d.getDay() + 6) % 7)) }
