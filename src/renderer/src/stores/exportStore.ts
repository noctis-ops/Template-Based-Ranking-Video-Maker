import { create } from 'zustand'
import type { Issue, VideoInstance } from '@shared/schema'
import { api } from '../lib/api'

export type ExportStatus = 'idle' | 'validating' | 'confirm' | 'running' | 'success' | 'error' | 'cancelled'

export interface ExportState {
  open: boolean
  status: ExportStatus
  fileName: string
  outputDir: string
  issues: Issue[]
  progress: number
  stage: string
  message: string
  item: number
  itemCount: number
  elapsedMs: number
  etaSec: number | null
  lastProgressAt: number
  outputPath: string | null
  durationSec: number
  error: { message: string; code?: string; detail?: string; logPath?: string } | null
  jobId: string | null
  showLog: boolean
  logText: string

  openDialog(instance: VideoInstance): Promise<void>
  close(): void
  setFileName(name: string): Promise<void>
  setOutputDir(dir: string): Promise<void>
  browseOutputDir(): Promise<void>
  start(instance: VideoInstance): Promise<void>
  cancel(): Promise<void>
  reset(): void
  attachEvents(): () => void
}

export const useExportStore = create<ExportState>((set, get) => ({
  open: false,
  status: 'idle',
  fileName: '',
  outputDir: '',
  issues: [],
  progress: 0,
  stage: 'validating',
  message: '',
  item: 0,
  itemCount: 0,
  elapsedMs: 0,
  etaSec: null,
  lastProgressAt: 0,
  outputPath: null,
  durationSec: 0,
  error: null,
  jobId: null,
  showLog: false,
  logText: '',

  openDialog: async (instance) => {
    const info = await api.app.info()
    const dir = info.ok ? info.data.outputDir : ''
    const name = instance.export.fileName ?? instance.name
    const issuesRes = await api.videos.validate(instance)
    set({
      open: true,
      status: 'confirm',
      fileName: name,
      outputDir: dir,
      issues: issuesRes.ok ? (issuesRes.data ?? []) : [],
      progress: 0,
      error: null,
      outputPath: null,
      showLog: false,
      jobId: null
    })
  },

  close: () => {
    const status = get().status
    if (status === 'running') return
    set({ open: false, status: 'idle', error: null, progress: 0, showLog: false })
  },

  setFileName: async (name) => {
    set({ fileName: name })
  },

  setOutputDir: async (dir) => {
    set({ outputDir: dir })
    await api.app.updateSettings({ outputDir: dir })
  },

  browseOutputDir: async () => {
    const res = await api.app.chooseOutputDir()
    if (res.ok && res.data) {
      set({ outputDir: res.data })
    }
  },

  start: async (instance) => {
    const { fileName, outputDir } = get()
    if (get().status === 'running') return
    set({
      status: 'running',
      progress: 0,
      stage: 'validating',
      message: 'Validating video',
      error: null,
      elapsedMs: 0,
      etaSec: null,
      lastProgressAt: Date.now(),
      outputPath: null
    })
    const withName: VideoInstance = { ...instance, export: { fileName } }
    const res = await api.render.start({ instance: withName, outputDir, fileName })
    if (!res.ok) {
      set({
        status: res.error?.code === 'E_RENDER_BUSY' ? 'error' : 'error',
        error: {
          message: res.error?.message ?? 'The export could not start.',
          code: res.error?.code,
          detail: res.error?.detail
        }
      })
      return
    }
    set({ jobId: res.data?.jobId ?? null })
  },

  cancel: async () => {
    const jobId = get().jobId
    if (!jobId) return
    await api.render.cancel(jobId)
  },

  reset: () => set({ status: 'idle', progress: 0, error: null, outputPath: null, showLog: false }),

  attachEvents: () => {
    const offProgress = api.render.onProgress((e) => {
      set((state) => ({
        progress: Math.max(state.progress, e.percent),
        stage: e.stage,
        message: e.message,
        item: e.item,
        itemCount: e.itemCount,
        elapsedMs: e.elapsedMs,
        etaSec: e.etaSec,
        lastProgressAt: Date.now()
      }))
    })
    const offDone = api.render.onDone((e) => {
      set({
        status: 'success',
        progress: 1,
        outputPath: e.outputPath,
        durationSec: e.durationSec,
        jobId: null
      })
    })
    const offError = api.render.onError(async (e) => {
      const logRes = e.logPath ? await api.app.readLog(60) : null
      const logText = logRes && logRes.ok ? (logRes.data ?? '') : ''
      set({
        status: 'error',
        error: { message: e.message, code: e.code, detail: e.detail, logPath: e.logPath },
        jobId: null,
        logText
      })
    })
    const offCancelled = api.render.onCancelled(() => {
      set({ status: 'cancelled', jobId: null })
    })
    return () => {
      offProgress()
      offDone()
      offError()
      offCancelled()
    }
  }
}))
