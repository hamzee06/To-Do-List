import {
  createUserWithEmailAndPassword, EmailAuthProvider, onAuthStateChanged, reauthenticateWithCredential,
  sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updatePassword, updateProfile, type User as FbUser,
} from 'firebase/auth'
import { doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { auth, db } from '@/lib/firebase'
import type { Profile, User } from '@/lib/types'

interface AuthCtx {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string, firstName: string) => Promise<void>
  logout: () => Promise<void>
  updateMe: (patch: { first_name?: string; profile?: Partial<Profile> }) => Promise<void>
  changePassword: (current: string, next: string) => Promise<void>
  sendReset: (email: string) => Promise<void>
}
const Ctx = createContext<AuthCtx>(null!)
export const useAuth = () => useContext(Ctx)

const browserTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
const defaultProfile = (): Profile => ({ timezone: browserTz(), theme: 'system', browser_notifications: true, email_reminders: false })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [fb, setFb] = useState<FbUser | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const ensured = useRef<string | null>(null)

  useEffect(() => onAuthStateChanged(auth, (u) => {
    setFb(u)
    if (!u) { setUser(null); setLoading(false); ensured.current = null }
  }), [])

  // Live profile document (timezone, theme, notification prefs).
  useEffect(() => {
    if (!fb) return
    return onSnapshot(doc(db, 'users', fb.uid), (snap) => {
      if (snap.exists()) {
        const d = snap.data()
        setUser({ id: fb.uid, email: fb.email ?? '', first_name: d.first_name ?? '', profile: { ...defaultProfile(), ...d.profile } })
        setLoading(false)
      } else if (!snap.metadata.fromCache && ensured.current !== fb.uid) {
        // First sign-in with no profile yet (e.g. registration write hasn't landed): create defaults once.
        ensured.current = fb.uid
        void setDoc(doc(db, 'users', fb.uid), { first_name: fb.displayName ?? '', profile: defaultProfile(), created_at: Date.now() })
      }
    }, () => setLoading(false))
  }, [fb])

  const login = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password)
  }, [])

  const register = useCallback(async (email: string, password: string, first_name: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password)
    ensured.current = cred.user.uid
    await Promise.all([
      first_name ? updateProfile(cred.user, { displayName: first_name }) : Promise.resolve(),
      setDoc(doc(db, 'users', cred.user.uid), { first_name, profile: defaultProfile(), created_at: Date.now() }),
    ])
  }, [])

  const logout = useCallback(async () => { await signOut(auth) }, [])

  const updateMe: AuthCtx['updateMe'] = useCallback(async (patch) => {
    if (!auth.currentUser) return
    const update: Record<string, unknown> = {}
    if (patch.first_name !== undefined) update.first_name = patch.first_name
    for (const [k, v] of Object.entries(patch.profile ?? {})) update[`profile.${k}`] = v
    await updateDoc(doc(db, 'users', auth.currentUser.uid), update)
    if (patch.first_name !== undefined) await updateProfile(auth.currentUser, { displayName: patch.first_name })
  }, [])

  const changePassword = useCallback(async (current: string, next: string) => {
    const u = auth.currentUser
    if (!u?.email) throw new Error('You are signed out.')
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, current)) // proves it's really them
    await updatePassword(u, next)
  }, [])

  const sendReset = useCallback(async (email: string) => {
    try { await sendPasswordResetEmail(auth, email.trim().toLowerCase()) } catch (e) {
      // Never reveal whether an account exists.
      if ((e as { code?: string }).code !== 'auth/user-not-found') throw e
    }
  }, [])

  return <Ctx.Provider value={{ user, loading, login, register, logout, updateMe, changePassword, sendReset }}>{children}</Ctx.Provider>
}
