import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, tokens } from '@/lib/api'
import type { Profile, User } from '@/lib/types'

interface AuthCtx {
  user: User | null
  loading: boolean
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

  useEffect(() => {
    if (!tokens.access) return
    api.get<User>('/me/').then((r) => setUser(r.data)).catch(() => tokens.clear()).finally(() => setLoading(false))
  }, [])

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

  return <Ctx.Provider value={{ user, loading, login, register, logout, updateMe }}>{children}</Ctx.Provider>
}
