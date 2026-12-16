import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface Toast { id: number; message: string; kind: 'success' | 'error' | 'info' }
const Ctx = createContext<(message: string, kind?: Toast['kind']) => void>(() => {})
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, message, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000)
  }, [])
  return (
    <Ctx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-20 right-4 z-[60] flex flex-col gap-2 md:bottom-4">
        {toasts.map((t) => (
          <div key={t.id} className={cn('pointer-events-auto rounded-lg border bg-surface px-4 py-2.5 text-sm shadow-card animate-fade-in',
            t.kind === 'error' && 'border-danger text-danger', t.kind === 'success' && 'border-success')}>
            {t.message}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
