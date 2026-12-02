import { contextBridge, ipcRenderer, webUtils } from 'electron'

/** Renderer → main surface. Exactly the functions in `RvmApi` are exposed. */
const invoke = ipcRenderer.invoke.bind(ipcRenderer)

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: unknown, payload: T): void => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api = {
  app: {
    info: () => invoke('app:info'),
    locateFfmpeg: () => invoke('app:locate-ffmpeg'),
    updateSettings: (patch: unknown) => invoke('app:update-settings', patch),
    chooseOutputDir: () => invoke('app:choose-output-dir'),
    openPath: (target: string) => invoke('app:open-path', target),
    showInFolder: (target: string) => invoke('app:show-in-folder', target),
    openLog: () => invoke('app:open-log'),
    readLog: (lines?: number) => invoke('app:read-log', lines),
    onRecovery: (cb: (payload: unknown) => void) => subscribe('app:recovery', cb),
    setCloseGuard: (active: boolean) => invoke('app:set-close-guard', active),
    quit: () => invoke('app:quit'),
    isElectron: true
  },
  templates: {
    list: () => invoke('templates:list'),
    create: (input: { name: string; width: number; height: number }) => invoke('templates:create', input),
    open: (id: string) => invoke('templates:open', id),
    save: (template: unknown) => invoke('templates:save', template),
    saveDraft: (template: unknown) => invoke('templates:save-draft', template),
    discardDraft: (id: string) => invoke('templates:discard-draft', id),
    duplicate: (id: string) => invoke('templates:duplicate', id),
    remove: (id: string) => invoke('templates:remove', id),
    rename: (id: string, name: string) => invoke('templates:rename', id, name),
    restoreBackup: (id: string) => invoke('templates:restore-backup', id),
    importAsset: (id: string, kind: string) => invoke('templates:import-asset', id, kind),
    assetUrl: (id: string, rel: string) => invoke('urls:template', id, rel),
    thumbUrl: (id: string, updatedAt?: string) => invoke('urls:template', id, 'thumb.png', updatedAt)
  },
  videos: {
    list: () => invoke('videos:list'),
    createFromTemplate: (templateId: string, name?: string) => invoke('videos:create', templateId, name),
    open: (id: string) => invoke('videos:open', id),
    autosave: (instance: unknown) => invoke('videos:autosave', instance),
    rename: (id: string, name: string) => invoke('videos:rename', id, name),
    duplicate: (id: string) => invoke('videos:duplicate', id),
    remove: (id: string) => invoke('videos:remove', id),
    updateDesign: (id: string) => invoke('videos:update-design', id),
    validate: (instance: unknown) => invoke('videos:validate', instance),
    thumbUrl: (id: string, updatedAt?: string) => invoke('urls:video', id, '', updatedAt),
    onSaveError: (cb: (payload: unknown) => void) => subscribe('videos:save-error', cb)
  },
  media: {
    importDialog: () => invoke('media:import-dialog'),
    importPaths: (paths: string[]) => invoke('media:import-paths', paths),
    get: (key: string) => invoke('media:get', key),
    info: (key: string) => invoke('media:get', key),
    regenerateThumbnail: (key: string) => invoke('media:regenerate-thumbnail', key),
    checkSlots: (slots: unknown) => invoke('media:check-slots', slots),
    probePaths: (paths: string[]) => invoke('media:import-paths', paths),
    thumbUrl: (key: string) => invoke('urls:media', key, 'thumb.jpg'),
    proxyUrl: (key: string) => invoke('urls:media', key, 'proxy.mp4'),
    onUpdated: (cb: (asset: unknown) => void) => subscribe('media:updated', cb)
  },
  render: {
    start: (req: unknown) => invoke('render:start', req),
    cancel: (jobId: string) => invoke('render:cancel', jobId),
    onProgress: (cb: (e: unknown) => void) => subscribe('render:progress', cb),
    onDone: (cb: (e: unknown) => void) => subscribe('render:done', cb),
    onError: (cb: (e: unknown) => void) => subscribe('render:error', cb),
    onCancelled: (cb: (e: unknown) => void) => subscribe('render:cancelled', cb)
  },
  /** Electron 32+: the only way to resolve a dropped File to a path. */
  pathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return null
    }
  }
}

contextBridge.exposeInMainWorld('api', api)

export type PreloadApi = typeof api
