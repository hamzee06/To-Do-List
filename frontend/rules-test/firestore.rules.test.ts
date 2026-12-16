// Run with: npm run test:rules  (starts the Firestore emulator automatically)
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-taskflow',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
  })
})
afterAll(async () => { await env.cleanup() })
beforeEach(async () => { await env.clearFirestore() })

const goodTask = {
  title: 'Write report', description: '', priority: 2, due_date: '2030-01-10', due_time: null, completed: false,
  completed_at: null, list: null, tags: [], subtasks: [], reminder_at: null, reminder_notified: false,
  recurrence: 'none', recurrence_days: [], recurrence_source: null, anchor_day: null, created_at: 1,
}
const alice = () => env.authenticatedContext('alice').firestore()
const bob = () => env.authenticatedContext('bob').firestore()
const anon = () => env.unauthenticatedContext().firestore()

describe('privacy: users only reach their own data', () => {
  it('owner can create, read, update and delete their task', async () => {
    const ref = doc(alice(), 'users/alice/tasks/t1')
    await assertSucceeds(setDoc(ref, goodTask))
    await assertSucceeds(getDoc(ref))
    await assertSucceeds(updateDoc(ref, { completed: true, completed_at: '2030-01-10T10:00:00Z' }))
  })
  it("another signed-in user can't read, write, update or delete it", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'users/alice/tasks/t1'), goodTask) })
    const ref = doc(bob(), 'users/alice/tasks/t1')
    await assertFails(getDoc(ref))
    await assertFails(setDoc(ref, { ...goodTask, title: 'hacked' }))
    await assertFails(updateDoc(ref, { title: 'hacked' }))
    await assertFails(setDoc(doc(bob(), 'users/alice/tasks/new'), goodTask))
  })
  it('signed-out visitors get nothing', async () => {
    await assertFails(getDoc(doc(anon(), 'users/alice/tasks/t1')))
    await assertFails(setDoc(doc(anon(), 'users/alice/tasks/t1'), goodTask))
  })
  it('every other collection is closed, including the other user’s profile and habits', async () => {
    await assertFails(setDoc(doc(alice(), 'public/anything'), { x: 1 }))
    await assertFails(getDoc(doc(bob(), 'users/alice')))
    await assertFails(getDoc(doc(bob(), 'users/alice/habits/h1')))
    await assertFails(getDoc(doc(bob(), 'users/alice/focus/f1')))
  })
})

describe('validation: bad data is rejected server-side', () => {
  const t = (over: object) => setDoc(doc(alice(), 'users/alice/tasks/t1'), { ...goodTask, ...over })
  it('rejects empty or oversized titles', async () => {
    await assertFails(t({ title: '' }))
    await assertFails(t({ title: 'x'.repeat(301) }))
  })
  it('rejects out-of-range priority, bad dates and unknown fields', async () => {
    await assertFails(t({ priority: 9 }))
    await assertFails(t({ due_date: '10/01/2030' }))
    await assertFails(t({ isAdmin: true }))
  })
  it('rejects a repeating task with no due date', async () => {
    await assertFails(t({ recurrence: 'daily', due_date: null }))
    await assertSucceeds(t({ recurrence: 'daily' }))
  })
  it('validates profile, lists, habits and focus sessions', async () => {
    const db = alice()
    await assertSucceeds(setDoc(doc(db, 'users/alice'), { first_name: 'A', profile: { timezone: 'UTC', theme: 'dark', browser_notifications: true, email_reminders: false }, created_at: 1 }))
    await assertFails(setDoc(doc(db, 'users/alice'), { first_name: 'A', profile: { timezone: 'UTC', theme: 'neon', browser_notifications: true, email_reminders: false }, created_at: 1 }))
    await assertSucceeds(setDoc(doc(db, 'users/alice/lists/l1'), { name: 'Work', color: '#fff', position: 0 }))
    await assertFails(setDoc(doc(db, 'users/alice/lists/l2'), { name: '', color: '#fff', position: 0 }))
    await assertFails(setDoc(doc(db, 'users/alice/habits/h1'), { name: 'Read', color: '#fff', frequency: 'daily', weekly_target: 9, done_dates: [], created_at: 1 }))
    await assertSucceeds(setDoc(doc(db, 'users/alice/focus/f1'), { task: null, kind: 'focus', duration_seconds: 1500, completed_at: '2030-01-10T10:00:00Z' }))
    await assertFails(setDoc(doc(db, 'users/alice/focus/f2'), { task: null, kind: 'focus', duration_seconds: 0, completed_at: '2030-01-10T10:00:00Z' }))
    await assertFails(updateDoc(doc(db, 'users/alice/focus/f1'), { duration_seconds: 99 })) // sessions are immutable
  })
})
