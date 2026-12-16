import axios, { AxiosError } from 'axios'

// Tokens live in localStorage (simple SPA approach; see README "Security notes").
const ACCESS = 'tf_access'
const REFRESH = 'tf_refresh'

export const tokens = {
  get access() { return localStorage.getItem(ACCESS) },
  get refresh() { return localStorage.getItem(REFRESH) },
  set(access: string, refresh?: string) {
    localStorage.setItem(ACCESS, access)
    if (refresh) localStorage.setItem(REFRESH, refresh)
  },
  clear() { localStorage.removeItem(ACCESS); localStorage.removeItem(REFRESH) },
}

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' })

api.interceptors.request.use((cfg) => {
  if (tokens.access) cfg.headers.Authorization = `Bearer ${tokens.access}`
  return cfg
})

let refreshing: Promise<string> | null = null
async function refreshAccess(): Promise<string> {
  const { data } = await axios.post(`${api.defaults.baseURL}/auth/refresh/`, { refresh: tokens.refresh })
  tokens.set(data.access, data.refresh) // refresh tokens rotate
  return data.access
}

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const orig = error.config as (typeof error.config & { _retried?: boolean }) | undefined
    const isAuthCall = orig?.url?.includes('/auth/')
    if (error.response?.status === 401 && orig && !orig._retried && !isAuthCall && tokens.refresh) {
      orig._retried = true
      try {
        refreshing ??= refreshAccess().finally(() => { refreshing = null }) // single-flight
        orig.headers.Authorization = `Bearer ${await refreshing}`
        return api(orig)
      } catch {
        tokens.clear()
        window.dispatchEvent(new Event('tf:logout'))
      }
    }
    return Promise.reject(error)
  },
)

/** Turn a DRF error response into one readable message. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const e = err as AxiosError<unknown>
  if (!e.response) return 'Cannot reach the server. Check your connection.'
  const d = e.response.data
  if (typeof d === 'string') return fallback
  if (d && typeof d === 'object') {
    const obj = d as Record<string, unknown>
    if (typeof obj.detail === 'string') return obj.detail
    const first = Object.entries(obj)[0]
    if (first) {
      const msg = Array.isArray(first[1]) ? String(first[1][0]) : typeof first[1] === 'string' ? first[1] : null
      if (msg) return first[0] === 'non_field_errors' ? msg : `${first[0].replace(/_/g, ' ')}: ${msg}`
    }
  }
  return fallback
}
