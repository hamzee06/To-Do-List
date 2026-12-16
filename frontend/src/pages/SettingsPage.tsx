import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, errorMessage, tokens } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/auth'
import { ACCENTS, useTheme } from '@/context/theme'
import { useToast } from '@/context/toast'
import { Button, FieldError, Input, Label, Select } from '@/components/ui/primitives'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border bg-surface p-5"><h2 className="mb-4 text-sm font-semibold">{title}</h2>{children}</section>
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-1.5">
      <span><span className="block text-sm">{label}</span>{hint && <span className="block text-xs text-muted">{hint}</span>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-9 shrink-0 cursor-pointer accent-[var(--accent)]" />
    </label>
  )
}

export function SettingsPage() {
  const { user, updateMe, logout } = useAuth()
  const { theme, setTheme, accent, setAccent } = useTheme()
  const toast = useToast()
  const navigate = useNavigate()
  const [name, setName] = useState(user?.first_name ?? '')
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [pwErr, setPwErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [perm, setPerm] = useState('Notification' in window ? Notification.permission : 'unsupported')
  const zones = useMemo(() => (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['UTC'], [])
  if (!user) return null

  const save = async (patch: Parameters<typeof updateMe>[0], msg = 'Saved') => {
    try { await updateMe(patch); toast(msg, 'success') } catch (e) { toast(errorMessage(e), 'error') }
  }

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cur) { setPwErr('Enter your current password.'); return }
    if (next.length < 8) { setPwErr('New password must be at least 8 characters.'); return }
    setBusy(true)
    try {
      const { data } = await api.post('/auth/change-password/', { current_password: cur, new_password: next })
      tokens.set(data.access, data.refresh)
      setCur(''); setNext(''); setPwErr(''); toast('Password changed.', 'success')
    } catch (err) {
      const d = (err as { response?: { data?: Record<string, string[]> } }).response?.data
      setPwErr(d?.current_password?.[0] ?? d?.new_password?.[0] ?? errorMessage(err))
    } finally { setBusy(false) }
  }

  const enableBrowser = async () => {
    if (!('Notification' in window)) { toast('This browser does not support notifications.', 'error'); return }
    const p = await Notification.requestPermission()
    setPerm(p)
    if (p === 'denied') toast('Blocked by your browser. Allow notifications in the site settings (lock icon in the address bar).', 'error')
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-6 md:px-8">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <Section title="Profile">
        <div className="space-y-3">
          <div><Label htmlFor="s-email">Email</Label><Input id="s-email" value={user.email} disabled /></div>
          <div><Label htmlFor="s-name">Name</Label><div className="flex gap-2"><Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} /><Button variant="secondary" onClick={() => save({ first_name: name.trim() })}>Save</Button></div></div>
          <div><Label htmlFor="s-tz">Timezone</Label>
            <Select id="s-tz" value={user.profile.timezone} onChange={(e) => save({ profile: { timezone: e.target.value } }, 'Timezone updated')}>
              {!zones.includes(user.profile.timezone) && <option>{user.profile.timezone}</option>}{zones.map((z) => <option key={z}>{z}</option>)}</Select>
            <p className="mt-1 text-xs text-muted">Controls what counts as “today” and when reminders fire.
              {Intl.DateTimeFormat().resolvedOptions().timeZone !== user.profile.timezone && <> Your browser is in <button className="text-accent hover:underline" onClick={() => save({ profile: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }, 'Timezone updated')}>{Intl.DateTimeFormat().resolvedOptions().timeZone}</button>.</>}</p></div>
        </div>
      </Section>

      <Section title="Appearance">
        <div className="mb-4 flex gap-2" role="group" aria-label="Theme">
          {(['light', 'dark', 'system'] as const).map((t) => (
            <button key={t} aria-pressed={theme === t} onClick={() => { setTheme(t); void save({ profile: { theme: t } }, 'Theme saved') }}
              className={cn('flex-1 rounded-lg border px-3 py-2 text-sm capitalize', theme === t ? 'border-accent bg-accent/10 text-accent' : 'hover:bg-surface-2')}>{t}</button>))}
        </div>
        <Label>Accent color</Label>
        <div className="flex gap-2">{ACCENTS.map((c) => (
          <button key={c} onClick={() => setAccent(c)} aria-label={`Accent ${c}`} aria-pressed={accent === c} className={cn('h-7 w-7 rounded-full ring-offset-2 ring-offset-surface', accent === c && 'ring-2 ring-fg')} style={{ background: c }} />))}</div>
      </Section>

      <Section title="Notifications">
        <Toggle checked={user.profile.browser_notifications} onChange={(v) => save({ profile: { browser_notifications: v } })} label="Browser notifications" hint="Shown while TaskFlow is open in a tab." />
        {user.profile.browser_notifications && perm !== 'granted' && (
          <div className="mb-2 rounded-lg bg-surface-2 p-3 text-xs">
            {perm === 'denied' ? 'Notifications are blocked for this site. Click the lock icon in your address bar and allow notifications, then reload.'
              : perm === 'unsupported' ? 'This browser does not support notifications.'
              : 'Your browser needs your permission before TaskFlow can show notifications.'}
            {perm === 'default' && <Button size="sm" className="mt-2 block" onClick={enableBrowser}>Allow notifications</Button>}
          </div>)}
        <Toggle checked={user.profile.email_reminders} onChange={(v) => save({ profile: { email_reminders: v } })} label="Email reminders" hint="Sent by the background worker even when the app is closed." />
      </Section>

      <Section title="Change password">
        <form onSubmit={changePassword} className="space-y-3" noValidate>
          <div><Label htmlFor="cur">Current password</Label><Input id="cur" type="password" autoComplete="current-password" value={cur} onChange={(e) => { setCur(e.target.value); setPwErr('') }} /></div>
          <div><Label htmlFor="new">New password</Label><Input id="new" type="password" autoComplete="new-password" value={next} onChange={(e) => { setNext(e.target.value); setPwErr('') }} /><FieldError message={pwErr} /></div>
          <Button type="submit" loading={busy}>Update password</Button>
        </form>
      </Section>

      <Button variant="outline" onClick={async () => { await logout(); navigate('/login') }}>Log out</Button>
    </div>
  )
}
