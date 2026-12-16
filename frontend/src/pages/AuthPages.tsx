import { CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '@/lib/api'
import { APP_NAME } from '@/lib/utils'
import { useAuth } from '@/context/auth'
import { Button, FieldError, Input, Label } from '@/components/ui/primitives'

function Card({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="grid min-h-full place-items-center bg-bg p-4">
      <div className="w-full max-w-sm animate-fade-in">
        <div className="mb-6 flex items-center justify-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-accent text-accent-fg"><CheckCircle2 className="h-5 w-5" /></div>
          <span className="text-xl font-semibold tracking-tight">{APP_NAME}</span>
        </div>
        <div className="rounded-2xl border bg-surface p-6 shadow-card">
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="mb-5 mt-1 text-sm text-muted">{subtitle}</p>
          {children}
        </div>
        {footer && <p className="mt-4 text-center text-sm text-muted">{footer}</p>}
      </div>
    </div>
  )
}

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!emailRe.test(email)) errs.email = 'Enter a valid email address.'
    if (!password) errs.password = 'Enter your password.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try { await login(email, password); navigate('/') } catch (err) {
      const status = (err as { response?: { status: number } }).response?.status
      setErrors({ form: status === 401 ? 'Incorrect email or password.' : errorMessage(err) })
    } finally { setBusy(false) }
  }

  return (
    <Card title="Welcome back" subtitle="Log in to your account." footer={<>New here? <Link to="/register" className="text-accent hover:underline">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div><Label htmlFor="email">Email</Label><Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /><FieldError message={errors.email} /></div>
        <div><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /><FieldError message={errors.password} /></div>
        <FieldError message={errors.form} />
        <Button type="submit" className="w-full" loading={busy}>Log in</Button>
        <Link to="/forgot-password" className="block text-center text-sm text-muted hover:text-fg">Forgot your password?</Link>
      </form>
    </Card>
  )
}

export function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!emailRe.test(email)) errs.email = 'Enter a valid email address.'
    if (password.length < 8) errs.password = 'Use at least 8 characters.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try { await register(email.trim().toLowerCase(), password, name.trim()); navigate('/') } catch (err) {
      const data = (err as { response?: { data?: Record<string, string[] | string> } }).response?.data
      if (data && typeof data === 'object') {
        const mapped: Record<string, string> = {}
        for (const [k, v] of Object.entries(data)) mapped[k === 'non_field_errors' ? 'form' : k] = Array.isArray(v) ? v[0] : String(v)
        setErrors(Object.keys(mapped).length ? mapped : { form: errorMessage(err) })
      } else setErrors({ form: errorMessage(err) })
    } finally { setBusy(false) }
  }

  return (
    <Card title="Create your account" subtitle="Organize tasks, habits and focus time in one place." footer={<>Already have an account? <Link to="/login" className="text-accent hover:underline">Log in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div><Label htmlFor="name">Name</Label><Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><Label htmlFor="email">Email</Label><Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /><FieldError message={errors.email} /></div>
        <div><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /><FieldError message={errors.password} /></div>
        <FieldError message={errors.form} />
        <Button type="submit" className="w-full" loading={busy}>Sign up</Button>
      </form>
    </Card>
  )
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!emailRe.test(email)) { setError('Enter a valid email address.'); return }
    setBusy(true)
    try { await api.post('/auth/forgot-password/', { email }); setSent(true) } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Card title="Reset your password" subtitle="We’ll email you a link to choose a new one." footer={<Link to="/login" className="text-accent hover:underline">Back to log in</Link>}>
      {sent ? <p role="status" className="rounded-lg bg-surface-2 p-3 text-sm">If an account exists for <b>{email}</b>, a reset link is on its way.</p> : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div><Label htmlFor="email">Email</Label><Input id="email" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError('') }} /><FieldError message={error} /></div>
          <Button type="submit" className="w-full" loading={busy}>Send reset link</Button>
        </form>
      )}
    </Card>
  )
}

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) { setError('Use at least 8 characters.'); return }
    setBusy(true)
    try {
      await api.post('/auth/reset-password/', { uid: params.get('uid'), token: params.get('token'), password })
      navigate('/login')
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Card title="Choose a new password" subtitle="Pick something you haven’t used before.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div><Label htmlFor="pw">New password</Label><Input id="pw" type="password" autoComplete="new-password" value={password} onChange={(e) => { setPassword(e.target.value); setError('') }} /><FieldError message={error} /></div>
        <Button type="submit" className="w-full" loading={busy}>Update password</Button>
      </form>
    </Card>
  )
}
