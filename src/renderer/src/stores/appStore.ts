import { create } from 'zustand'
import type { AppInfo } from '@shared/ipc'
import type { AppSettings } from '@shared/schema'
import { api } from '../lib/api'

export type Route =
  | { name: 'home' }
  | { name: 'template'; id: string }
  | { name: 'video'; id: string }

export interface Toast {
  id: number
  kind: 'info' | 'success' | 'error' | 'warning'
  message: string
  detail?: string
  action?: { label: string; run: () => void }
  /** error details that can be inspected in the log panel */
  loggable?: boolean
}

export interface RecoveryState {
  resume: { kind: 'template' | 'video'; id: string; name?: string } | null
  interruptedRenders: string[]
}

interface AppState {
  route: Route
  info: AppInfo | null
  settings: AppSettings | null
  loading: boolean
  bootError: string | null
  toasts: Toast[]
  recovery: RecoveryState
  logOpen: boolean
  closeGuard: boolean
  navigate(route: Route): void
  refreshInfo(): Promise<void>
  setSettings(settings: AppSettings): void
  toast(t: Omit<Toast, 'id'>): void
  dismissToast(id: number): void
  setRecovery(patch: Partial<RecoveryState>): void
  setLogOpen(open: boolean): void
  setCloseGuard(active: boolean): void
  ffmpegReady(): boolean
}

let toastId = 1

export const useAppStore = create<AppState>((set, get) => ({
  route: { name: 'home' },
  info: null,
  settings: null,
  loading: true,
  bootError: null,
  toasts: [],
  recovery: { resume: null, interruptedRenders: [] },
  logOpen: false,
  closeGuard: false,

  navigate: (route) => set({ route }),

  refreshInfo: async () => {
    try {
      const res = await api.app.info()
      if (!res.ok) {
        set({ loading: false, bootError: res.error.message })
        return
      }
      set({ info: res.data, settings: res.data.settings, loading: false, bootError: null })
    } catch (err) {
      set({ loading: false, bootError: (err as Error).message })
    }
  },

  setSettings: (settings) => set({ settings, info: get().info ? { ...get().info!, settings } : null }),

  toast: (t) => {
    const id = toastId++
    set({ toasts: [...get().toasts, { ...t, id }] })
    const ttl = t.kind === 'error' ? 9000 : 4500
    setTimeout(() => {
      set({ toasts: get().toasts.filter((x) => x.id !== id) })
    }, ttl)
  },

  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),

  setRecovery: (patch) => set({ recovery: { ...get().recovery, ...patch } }),

  setLogOpen: (open) => set({ logOpen: open }),

  setCloseGuard: (active) => {
    set({ closeGuard: active })
    void api?.app?.setCloseGuard(active)
  },

  ffmpegReady: () => Boolean(get().info?.ffmpeg.ok)
}))

export function toastError(err: unknown): void {
  const e = err as Error & { code?: string; detail?: string }
  useAppStore.getState().toast({
    kind: 'error',
    message: e.message ?? 'Something went wrong.',
    detail: e.detail,
    loggable: true
  })
}
