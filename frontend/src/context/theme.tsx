import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

type Theme = 'light' | 'dark' | 'system'
const Ctx = createContext<{ theme: Theme; setTheme: (t: Theme) => void; accent: string; setAccent: (c: string) => void }>(null!)
export const useTheme = () => useContext(Ctx)

export const ACCENTS = ['#4f6ef7', '#7c5cff', '#e5484d', '#f59e0b', '#22a06b', '#0ea5b7']

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => (localStorage.getItem('tf_theme') as Theme) || 'system')
  const [accent, setAccentState] = useState(() => localStorage.getItem('tf_accent') || ACCENTS[0])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && mq.matches))
    apply()
    mq.addEventListener('change', apply) // follows OS changes while on "system"
    return () => mq.removeEventListener('change', apply)
  }, [theme])

  useEffect(() => { document.documentElement.style.setProperty('--accent', accent) }, [accent])

  const setTheme = (t: Theme) => { localStorage.setItem('tf_theme', t); setThemeState(t) }
  const setAccent = (c: string) => { localStorage.setItem('tf_accent', c); setAccentState(c) }
  return <Ctx.Provider value={{ theme, setTheme, accent, setAccent }}>{children}</Ctx.Provider>
}
