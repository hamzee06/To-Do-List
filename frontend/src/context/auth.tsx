import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, tokens } from '@/lib/api'
import type { Profile, User } from '@/lib/types'

interface AuthCtx {
  user: User | null
  loading: boolean
  /** Saved session exists but the server couldn't be reached (offline / server down). */
  unreachable: boolean
  retry: () => void
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string, firstName: string) => Promise<void>
  logout: () => Promise<void>
  updateMe: (patch: { first_name?: string; profile?: Partial<Profile> }) => Promise<void>
}
const Ctx = createContext<AuthCtx>(null!)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(!!tokens.access)
  const [unreachable, setUnreachable] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!tokens.access) return
    setLoading(true); setUnreachable(false)
    api.get<User>('/me/').then((r) => setUser(r.data)).catch((e) => {
      // Only a genuine 401 (after the interceptor's refresh attempt) means the session is gone.
      // Network errors / 5xx must NOT sign the user out — e.g. a phone with flaky signal or an offline PWA.
      if (e?.response?.status === 401) tokens.clear()
      else setUnreachable(true)
    }).finally(() => setLoading(false))
  }, [attempt])

  useEffect(() => {
    const onLogout = () => setUser(null)
    window.addEventListener('tf:logout', onLogout)
    return () => window.removeEventListener('tf:logout', onLogout)
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await api.post('/auth/login/', { email: email.trim().toLowerCase(), password })
    tokens.set(data.access, data.refresh)
    setUser((await api.get<User>('/me/')).data)
  }, [])

  const register = useCallback(async (email: string, password: string, first_name: string) => {
    const { data } = await api.post('/auth/register/', { email, password, first_name })
    tokens.set(data.access, data.refresh)
    setUser(data.user)
  }, [])

  const logout = useCallback(async () => {
    try { await api.post('/auth/logout/', { refresh: tokens.refresh }) } catch { /* token already invalid */ }
    tokens.clear()
    setUser(null)
  }, [])

  const updateMe: AuthCtx['updateMe'] = useCallback(async (patch) => {
    setUser((await api.patch<User>('/me/', patch)).data)
  }, [])

  const retry = useCallback(() => setAttempt((a) => a + 1), [])
  return <Ctx.Provider value={{ user, loading, unreachable, retry, login, register, logout, updateMe }}>{children}</Ctx.Provider>
}
