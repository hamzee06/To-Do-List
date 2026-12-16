import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import {
  connectFirestoreEmulator, initializeFirestore, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager,
} from 'firebase/firestore'

// Web app config is NOT secret (it only identifies the project); access is enforced by firestore.rules.
const env = import.meta.env
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
}
export const useEmulator = env.VITE_USE_EMULATOR === 'true'
export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.appId) || useEmulator

// Placeholder values keep the SDK from throwing at import time when the project isn't configured yet;
// App.tsx shows a setup screen in that case and never talks to Firebase.
const app = initializeApp(useEmulator
  ? { apiKey: 'demo', projectId: config.projectId || 'demo-taskflow', appId: 'demo' }
  : firebaseConfigured ? config : { apiKey: 'unconfigured', projectId: 'unconfigured', appId: 'unconfigured' })
export const auth = getAuth(app)
// Offline-capable cache in real use (tasks work without signal and sync later); memory cache with the emulator.
export const db = initializeFirestore(app, {
  localCache: useEmulator ? memoryLocalCache() : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})

if (useEmulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
