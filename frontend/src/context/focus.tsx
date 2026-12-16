import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '@/lib/api'
import { useToast } from './toast'

export type Mode = 'focus' | 'short_break' | 'long_break'
export interface PomoSettings { focus: number; short: number; long: number; longEvery: number }
export const DEFAULT_SETTINGS: PomoSettings = { focus: 25, short: 5, long: 15, longEvery: 4 }

interface Persisted {
  mode: Mode
  status: 'idle' | 'running' | 'paused'
  endAt: number | null      // epoch ms while running
  remainingMs: number       // while idle/paused
  taskId: string | null
  cycle: number             // focus sessions completed in the current round
}

const KEY = 'tf_timer'
const SKEY = 'tf_pomo'
const loadSettings = (): PomoSettings => {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SKEY) || '{}') } } catch { return DEFAULT_SETTINGS }
}
export const modeMinutes = (m: Mode, s: PomoSettings) => (m === 'focus' ? s.focus : m === 'short_break' ? s.short : s.long)

function initial(s: PomoSettings): Persisted {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null') as Persisted | null
    if (p?.mode) return p
  } catch { /* ignore corrupt state */ }
  return { mode: 'focus', status: 'idle', endAt: null, remainingMs: s.focus * 60_000, taskId: null, cycle: 0 }
}

function beep() {
  try {
    const ctx = new AudioContext()
    ;[0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination)
      g.gain.setValueAtTime(0.2, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2)
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2)
    })
  } catch { /* audio unavailable */ }
}

interface FocusCtx {
  state: Persisted
  remainingMs: number
  settings: PomoSettings
  setSettings: (s: PomoSettings) => void
  start: () => void
  pause: () => void
  reset: () => void
  skip: () => void
  selectTask: (id: string | null) => void
  sessionsVersion: number
}
const Ctx = createContext<FocusCtx>(null!)
export const useFocus = () => useContext(Ctx)

export function FocusProvider({ children }: { children: ReactNode }) {
  const toast = useToast()
  const [settings, setSettingsState] = useState(loadSettings)
  const [state, setState] = useState<Persisted>(() => initial(loadSettings()))
  const [now, setNow] = useState(Date.now())
  const [sessionsVersion, setSessionsVersion] = useState(0)
  const completing = useRef(false)

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)) }, [state])

  // Display tick only. Truth is `endAt`, so throttled/background tabs never drift.
  useEffect(() => {
    if (state.status !== 'running') return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [state.status])

  const remainingMs = state.status === 'running' && state.endAt ? Math.max(0, state.endAt - now) : state.remainingMs

  const advance = useCallback((from: Persisted, s: PomoSettings, counted: boolean): Persisted => {
    let cycle = from.cycle
    let mode: Mode = 'focus'
    if (from.mode === 'focus') {
      if (counted) cycle += 1
      mode = cycle > 0 && cycle % s.longEvery === 0 && counted ? 'long_break' : 'short_break'
    }
    return { ...from, mode, cycle, status: 'idle', endAt: null, remainingMs: modeMinutes(mode, s) * 60_000 }
  }, [])

  const complete = useCallback(async (from: Persisted) => {
    if (completing.current) return
    completing.current = true
    const finishedAt = from.endAt ? new Date(Math.min(from.endAt, Date.now())).toISOString() : new Date().toISOString()
    const next = advance(from, settings, true)
    setState(next)
    beep()
    if (from.mode === 'focus') {
      try {
        await api.post('/focus/', {
          task: from.taskId, kind: 'focus', duration_seconds: settings.focus * 60, completed_at: finishedAt,
        })
        setSessionsVersion((v) => v + 1)
      } catch { toast('Session finished, but saving it failed.', 'error') }
    }
    const msg = from.mode === 'focus' ? 'Focus session complete. Time for a break!' : 'Break over. Ready to focus?'
    toast(msg, 'success')
    if ('Notification' in window && Notification.permission === 'granted') new Notification('TaskFlow', { body: msg })
    completing.current = false
  }, [advance, settings, toast])

  useEffect(() => {
    if (state.status === 'running' && state.endAt && now >= state.endAt) void complete(state)
  }, [now, state, complete])

  // Page reopened after a session ended while closed: tick once immediately.
  useEffect(() => { setNow(Date.now()) }, [])

  const start = () => setState((s) => {
    const rem = s.remainingMs > 0 ? s.remainingMs : modeMinutes(s.mode, settings) * 60_000
    setNow(Date.now())
    return { ...s, status: 'running', endAt: Date.now() + rem }
  })
  const pause = () => setState((s) => (s.status !== 'running' ? s : { ...s, status: 'paused', endAt: null, remainingMs: Math.max(0, (s.endAt ?? 0) - Date.now()) }))
  const reset = () => setState((s) => ({ ...s, status: 'idle', endAt: null, remainingMs: modeMinutes(s.mode, settings) * 60_000 }))
  const skip = () => setState((s) => advance(s, settings, false))
  const selectTask = (id: string | null) => setState((s) => ({ ...s, taskId: id }))
  const setSettings = (s: PomoSettings) => {
    localStorage.setItem(SKEY, JSON.stringify(s))
    setSettingsState(s)
    setState((st) => (st.status === 'idle' ? { ...st, remainingMs: modeMinutes(st.mode, s) * 60_000 } : st))
  }

  return (
    <Ctx.Provider value={{ state, remainingMs, settings, setSettings, start, pause, reset, skip, selectTask, sessionsVersion }}>
      {children}
    </Ctx.Provider>
  )
}
