import type { AppInfo, OpenedTemplate, OpenedVideo, TemplateSummary, VideoSummary } from '@shared/ipc'
import type { AppSettings, Issue, MediaAsset, Slot, Template, VideoInstance } from '@shared/schema'

export interface RvmApiShape {
  app: {
    info(): Promise<{ ok: true; data: AppInfo } | { ok: false; error: { code: string; message: string } }>
    locateFfmpeg(): Promise<{ ok: boolean; data?: AppSettings; error?: { code: string; message: string } }>
    updateSettings(patch: Partial<AppSettings>): Promise<{ ok: boolean; data?: AppSettings; error?: { code: string; message: string } }>
    chooseOutputDir(): Promise<{ ok: boolean; data?: string | null; error?: { message: string } }>
    openPath(target: string): Promise<{ ok: boolean; error?: { message: string } }>
    showInFolder(target: string): Promise<{ ok: boolean }>
    openLog(): Promise<{ ok: boolean }>
    readLog(lines?: number): Promise<{ ok: boolean; data?: string }>
    setCloseGuard(active: boolean): Promise<{ ok: boolean }>
    onRecovery(cb: (payload: unknown) => void): () => void
    quit(): Promise<{ ok: boolean }>
    isElectron: boolean
  }
  templates: {
    list(): Promise<{ ok: boolean; data?: TemplateSummary[]; error?: { message: string } }>
    create(input: { name: string; width: number; height: number }): Promise<{ ok: boolean; data?: OpenedTemplate; error?: { message: string } }>
    open(id: string): Promise<{ ok: boolean; data?: OpenedTemplate; error?: { message: string } }>
    save(template: Template): Promise<{ ok: boolean; data?: { template: Template; issues: Issue[]; thumbUrl: string | null }; error?: { message: string } }>
    saveDraft(template: Template): Promise<{ ok: boolean }>
    discardDraft(id: string): Promise<{ ok: boolean }>
    duplicate(id: string): Promise<{ ok: boolean; data?: TemplateSummary }>
    remove(id: string): Promise<{ ok: boolean }>
    rename(id: string, name: string): Promise<{ ok: boolean }>
    restoreBackup(id: string): Promise<{ ok: boolean; data?: OpenedTemplate; error?: { message: string } }>
    importAsset(id: string, kind: 'background' | 'decoration' | 'music' | 'font'): Promise<{ ok: boolean; data?: { relativePath: string; previewUrl?: string } | null }>
    assetUrl(id: string, rel: string): Promise<string>
    thumbUrl(id: string, updatedAt?: string): Promise<string>
  }
  videos: {
    list(): Promise<{ ok: boolean; data?: VideoSummary[] }>
    createFromTemplate(templateId: string, name?: string): Promise<{ ok: boolean; data?: OpenedVideo; error?: { message: string } }>
    open(id: string): Promise<{ ok: boolean; data?: OpenedVideo; error?: { message: string } }>
    autosave(instance: VideoInstance): Promise<{ ok: boolean; data?: { savedAt: string }; error?: { message: string } }>
    rename(id: string, name: string): Promise<{ ok: boolean }>
    duplicate(id: string): Promise<{ ok: boolean; data?: VideoSummary }>
    remove(id: string): Promise<{ ok: boolean }>
    updateDesign(id: string): Promise<{ ok: boolean; data?: OpenedVideo; error?: { message: string } }>
    validate(instance: VideoInstance): Promise<{ ok: boolean; data?: Issue[] }>
    thumbUrl(id: string, updatedAt?: string): Promise<string>
    onSaveError(cb: (payload: { message: string }) => void): () => void
  }
  media: {
    importDialog(): Promise<{ ok: boolean; data?: { assets: MediaAsset[]; rejected: { path: string; code: string; message: string }[] }; error?: { message: string } }>
    importPaths(paths: string[]): Promise<{ ok: boolean; data?: { assets: MediaAsset[]; rejected: { path: string; code: string; message: string }[] }; error?: { message: string } }>
    get(key: string): Promise<{ ok: boolean; data?: MediaAsset | null }>
    info(key: string): Promise<{ ok: boolean; data?: MediaAsset | null }>
    regenerateThumbnail(key: string): Promise<{ ok: boolean; data?: MediaAsset }>
    checkSlots(slots: Slot[]): Promise<{ ok: boolean; data?: Record<string, { status: string; durationSec?: number; hasAudio?: boolean; isHdr?: boolean; proxyStatus?: string; kind?: string }> }>
    probePaths(paths: string[]): Promise<{ ok: boolean; data?: { assets: MediaAsset[]; rejected: { path: string; code: string; message: string }[] } }>
    thumbUrl(key: string): Promise<string>
    proxyUrl(key: string): Promise<string>
    onUpdated(cb: (asset: MediaAsset) => void): () => void
  }
  render: {
    start(req: { instance: VideoInstance; outputDir: string; fileName: string }): Promise<{ ok: boolean; data?: { jobId: string }; error?: { code: string; message: string; detail?: string } }>
    cancel(jobId: string): Promise<{ ok: boolean }>
    onProgress(cb: (e: { percent: number; stage: string; item: number; itemCount: number; message: string; elapsedMs: number; etaSec: number | null }) => void): () => void
    onDone(cb: (e: { outputPath: string; durationSec: number; elapsedMs: number }) => void): () => void
    onError(cb: (e: { code: string; message: string; detail?: string; logPath?: string }) => void): () => void
    onCancelled(cb: (e: { jobId: string }) => void): () => void
  }
  pathForFile?(file: File): string | null
}

declare global {
  interface Window {
    api?: RvmApiShape
  }
}

export const api: RvmApiShape = window.api as RvmApiShape

export function isDesktop(): boolean {
  return Boolean(window.api?.app?.isElectron)
}

export async function unwrap<T>(p: Promise<{ ok: boolean; data?: T; error?: { message: string; code?: string } }>, fallback: string): Promise<T> {
  const res = await p
  if (!res.ok) throw new Error(res.error?.message ?? fallback)
  return res.data as T
}
