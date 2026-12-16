/** Turn Firebase / network errors into one readable sentence. */
const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/wrong-password': 'Incorrect password.',
  'auth/user-not-found': 'Incorrect email or password.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/email-already-in-use': 'An account with this email already exists.',
  'auth/weak-password': 'Password is too weak. Use at least 8 characters.',
  'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
  'auth/network-request-failed': 'Cannot reach the server. Check your connection.',
  'auth/requires-recent-login': 'Please log in again to do this.',
  'permission-denied': 'You don’t have permission to do that.',
  'unavailable': 'Cannot reach the server. Check your connection.',
  'failed-precondition': 'Something changed while saving. Please try again.',
}

export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const e = err as { code?: string; message?: string }
  if (e?.code && MESSAGES[e.code]) return MESSAGES[e.code]
  if (e?.code?.startsWith('auth/')) return fallback
  if (e?.message && !e.code && !/firebase|firestore/i.test(e.message)) return e.message // our own validation errors
  return fallback
}
