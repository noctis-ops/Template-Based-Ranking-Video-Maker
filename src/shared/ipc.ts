import type {
  AppSettings,
  Issue,
  MediaAsset,
  Result,
  Slot,
  Template,
  VideoInstance
} from './schema'

export interface AppInfo {
  version: string
  platform: string
  ffmpeg: {
    ok: boolean
    version: string | null
    error: string | null
    source: string | null
    path: string | null
  }
  settings: AppSettings
  dataDir: string
  outputDir: string
  fonts: string[]
  /** dev builds allow the vite HMR websocket */
  isDev: boolean
}

export interface TemplateSummary {
  id: string
  name: string
  updatedAt: string
  createdAt: string
  thumbUrl: string | null
  invalid: boolean
  issues: Issue[]
  hasDraft: boolean
}

export interface VideoSummary {
  id: string
  name: string
  updatedAt: string
  createdAt: string
  templateName: string
  templateId: string
  thumbUrl: string | null
  slotCount: number
  invalid: boolean
  designOutdated: boolean
}

export interface OpenedTemplate {
  template: Template
  issues: Issue[]
  draft: Template | null
  thumbUrl: string | null
}

export interface OpenedVideo {
  instance: VideoInstance
  issues: Issue[]
  thumbUrl: string | null
  designOutdated: boolean
  templateExists: boolean
}

export interface ImportResult {
  assets: MediaAsset[]
  rejected: { path: string; code: string; message: string }[]
}

export interface RenderStartRequest {
  instance: VideoInstance
  outputDir: string
  fileName: string
}

export interface RenderProgressEvent {
  percent: number
  stage: 'validating' | 'preparing' | 'rendering' | 'finalizing' | 'done'
  item: number
  itemCount: number
  message: string
  elapsedMs: number
  etaSec: number | null
}

export interface RenderDoneEvent {
  outputPath: string
  durationSec: number
  elapsedMs: number
}

export interface RenderErrorEvent {
  code: string
  message: string
  detail?: string
  logPath?: string | null
}

/** The typed surface exposed on `window.api` (preload). */
export interface RvmApi {
  app: {
    info(): Promise<Result<AppInfo>>
    locateFfmpeg(): Promise<Result<AppSettings>>
    updateSettings(patch: Partial<AppSettings>): Promise<Result<AppSettings>>
    chooseOutputDir(): Promise<Result<string | null>>
    openPath(target: string): Promise<Result<true>>
    showInFolder(target: string): Promise<Result<true>>
    openLog(): Promise<Result<true>>
    readLog(tailLines?: number): Promise<Result<string>>
    onRecovery(cb: (payload: { kind: 'video' | 'template'; id: string; name: string }) => void): () => void
    setCloseGuard(active: boolean): Promise<Result<true>>
    quit(): Promise<Result<true>>
    isElectron: boolean
  }
  templates: {
    list(): Promise<Result<TemplateSummary[]>>
    create(input: { name: string; width: number; height: number }): Promise<Result<OpenedTemplate>>
    open(id: string): Promise<Result<OpenedTemplate>>
    save(template: Template): Promise<Result<{ template: Template; issues: Issue[]; thumbUrl: string }>>
    saveDraft(template: Template): Promise<Result<true>>
    discardDraft(id: string): Promise<Result<true>>
    duplicate(id: string): Promise<Result<TemplateSummary>>
    remove(id: string): Promise<Result<true>>
    rename(id: string, name: string): Promise<Result<true>>
    restoreBackup(id: string): Promise<Result<OpenedTemplate>>
    importAsset(
      id: string,
      kind: 'background' | 'decoration' | 'music' | 'font'
    ): Promise<Result<{ relativePath: string; previewUrl?: string } | null>>
    assetUrl(id: string, relativePath: string): string
    thumbUrl(id: string, updatedAt?: string): string
  }
  videos: {
    list(): Promise<Result<VideoSummary[]>>
    createFromTemplate(templateId: string, name?: string): Promise<Result<OpenedVideo>>
    open(id: string): Promise<Result<OpenedVideo>>
    autosave(instance: VideoInstance): Promise<Result<{ savedAt: string }>>
    rename(id: string, name: string): Promise<Result<true>>
    duplicate(id: string): Promise<Result<VideoSummary>>
    remove(id: string): Promise<Result<true>>
    updateDesign(id: string): Promise<Result<OpenedVideo>>
    validate(instance: VideoInstance): Promise<Result<Issue[]>>
    thumbUrl(id: string, updatedAt?: string): string
    onSaveError(cb: (payload: { message: string }) => void): () => void
  }
  media: {
    importDialog(): Promise<Result<ImportResult>>
    importPaths(paths: string[]): Promise<Result<ImportResult>>
    get(key: string): Promise<Result<MediaAsset | null>>
    info(key: string): Promise<Result<MediaAsset | null>>
    regenerateThumbnail(key: string): Promise<Result<MediaAsset>>
    checkSlots(slots: Slot[]): Promise<Result<Record<string, { status: string; durationSec?: number; hasAudio?: boolean; isHdr?: boolean; proxyStatus?: string; kind?: string }>>>
    probePaths(paths: string[]): Promise<Result<ImportResult>>
    thumbUrl(key: string): string
    proxyUrl(key: string): string
    onUpdated(cb: (asset: MediaAsset) => void): () => void
  }
  render: {
    start(req: RenderStartRequest): Promise<Result<{ jobId: string }>>
    cancel(jobId: string): Promise<Result<true>>
    onProgress(cb: (e: RenderProgressEvent) => void): () => void
    onDone(cb: (e: RenderDoneEvent) => void): () => void
    onError(cb: (e: RenderErrorEvent) => void): () => void
    onCancelled(cb: (e: { jobId: string }) => void): () => void
  }
}
