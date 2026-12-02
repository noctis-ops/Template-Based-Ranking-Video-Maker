import { app, ipcMain, dialog, BrowserWindow, shell } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import type { Slot, VideoInstance } from '@shared/schema'
import { TemplateSchema, VideoInstanceSchema } from '@shared/schema'
import type { RenderProgressEvent } from '@shared/ipc'
import type { Workspace } from '../services/workspace'
import { assetUrl, VIDEO_EXTENSIONS, IMAGE_EXTENSIONS } from '../services/assetUrl'

import { guard, fail } from './respond'
import type { Logger } from '../services/logger'

export interface IpcDeps {
  workspace: Workspace
  logger: Logger
  isDev: boolean
  onBusyChange: (busy: boolean) => void
}

function send(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

/**
 * §9 — thin IPC handlers. All validation of *shapes* happens here, all business
 * logic in the workspace/services.
 */
export function registerIpc(deps: IpcDeps): void {
  const { workspace: ws, logger } = deps

  /* --------------------------------- app --------------------------------- */
  ipcMain.handle('app:info', () => guard(logger, 'ipc:app.info', () => ws.info()))

  ipcMain.handle('app:update-settings', (_e, patch: unknown) =>
    guard(logger, 'ipc:app.settings', () => {
      if (typeof patch !== 'object' || patch === null) throw new Error('Invalid settings patch.')
      return ws.updateSettings(patch as never)
    })
  )

  ipcMain.handle('app:choose-output-dir', () =>
    guard(logger, 'ipc:app.chooseOutput', async () => {
      const res = await dialog.showOpenDialog({
        title: 'Choose output folder',
        properties: ['openDirectory', 'createDirectory'],
        defaultPath: ws.settings.get().outputDir
      })
      if (res.canceled || !res.filePaths[0]) return null
      ws.updateSettings({ outputDir: res.filePaths[0] })
      return res.filePaths[0]
    })
  )

  ipcMain.handle('app:locate-ffmpeg', () =>
    guard(logger, 'ipc:app.locateFfmpeg', async () => {
      const res = await dialog.showOpenDialog({
        title: 'Locate ffmpeg executable',
        properties: ['openFile'],
        filters: [{ name: 'ffmpeg', extensions: ['exe', ''] }]
      })
      if (res.canceled || !res.filePaths[0]) return ws.settings.get()
      ws.updateSettings({ ffmpegPathOverride: res.filePaths[0] })
      ws.refreshFfmpeg()
      return ws.settings.get()
    })
  )

  ipcMain.handle('app:open-path', (_e, target: string) =>
    guard(logger, 'ipc:app.openPath', async () => {
      const err = await shell.openPath(target)
      if (err) throw new Error(err)
      return true as const
    })
  )

  ipcMain.handle('app:show-in-folder', (_e, target: string) =>
    guard(logger, 'ipc:app.showInFolder', () => {
      shell.showItemInFolder(target)
      return true as const
    })
  )

  ipcMain.handle('app:open-log', () =>
    guard(logger, 'ipc:app.openLog', async () => {
      const err = await shell.openPath(ws.paths.appLog)
      if (err) throw new Error(err)
      return true as const
    })
  )

  ipcMain.handle('app:read-log', (_e, lines?: number) =>
    guard(logger, 'ipc:app.readLog', () => ws.readLog(lines ?? 400))
  )

  ipcMain.handle('app:set-close-guard', (_e, active: boolean) =>
    guard(logger, 'ipc:app.closeGuard', () => {
      deps.onBusyChange(Boolean(active))
      return true as const
    })
  )

  /* ------------------------------ templates ------------------------------ */
  ipcMain.handle('templates:list', () => guard(logger, 'ipc:templates.list', () => ws.listTemplates()))

  ipcMain.handle('templates:create', (_e, input: { name: string; width: number; height: number }) =>
    guard(logger, 'ipc:templates.create', async () => {
      const name = String(input?.name ?? '').trim() || 'Untitled template'
      const width = Number(input?.width)
      const height = Number(input?.height)
      if (![360, 720, 1080, 1440, 2160].includes(width) || ![640, 1280, 1920, 2560, 3840].includes(height)) {
        throw Object.assign(new Error('Unsupported canvas size.'), { code: 'T_CANVAS' })
      }
      return ws.createTemplate({ name, width, height })
    })
  )

  ipcMain.handle('templates:open', (_e, id: string) =>
    guard(logger, 'ipc:templates.open', () => {
      ws.setLastOpened({ kind: 'template', id })
      return ws.openTemplate(id)
    })
  )

  ipcMain.handle('templates:save', (_e, raw: unknown) =>
    guard(logger, 'ipc:templates.save', async () => {
      const parsed = TemplateSchema.safeParse(raw)
      if (!parsed.success) {
        throw Object.assign(new Error('The template could not be saved because its shape is invalid.'), {
          code: 'T_FORMAT',
          detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
        })
      }
      return ws.saveTemplate(parsed.data)
    })
  )

  ipcMain.handle('templates:save-draft', (_e, raw: unknown) =>
    guard(logger, 'ipc:templates.draft', () => {
      const parsed = TemplateSchema.safeParse(raw)
      if (!parsed.success) throw Object.assign(new Error('Draft is not a valid template.'), { code: 'T_FORMAT' })
      ws.saveTemplateDraft(parsed.data)
      return true as const
    })
  )

  ipcMain.handle('templates:discard-draft', (_e, id: string) =>
    guard(logger, 'ipc:templates.discardDraft', () => {
      ws.templates.discardDraft(id)
      return true as const
    })
  )

  ipcMain.handle('templates:duplicate', (_e, id: string) =>
    guard(logger, 'ipc:templates.duplicate', () => ws.duplicateTemplate(id))
  )

  ipcMain.handle('templates:remove', (_e, id: string) =>
    guard(logger, 'ipc:templates.remove', async () => {
      await ws.deleteTemplate(id)
      return true as const
    })
  )

  ipcMain.handle('templates:rename', (_e, id: string, name: string) =>
    guard(logger, 'ipc:templates.rename', () => {
      ws.templates.rename(id, String(name).trim() || 'Untitled template')
      return true as const
    })
  )

  ipcMain.handle('templates:restore-backup', (_e, id: string) =>
    guard(logger, 'ipc:templates.restore', () => ws.restoreTemplateBackup(id))
  )

  ipcMain.handle(
    'templates:import-asset',
    (_e, id: string, kind: 'background' | 'decoration' | 'music' | 'font') =>
      guard(logger, 'ipc:templates.importAsset', async () => {
        const filters =
          kind === 'music'
            ? [{ name: 'Audio', extensions: ['mp3', 'm4a', 'wav', 'aac', 'ogg'] }]
            : kind === 'font'
              ? [{ name: 'Fonts', extensions: ['ttf', 'otf', 'woff', 'woff2'] }]
              : [{ name: 'Images', extensions: [...IMAGE_EXTENSIONS] }]
        const res = await dialog.showOpenDialog({ title: `Import ${kind}`, properties: ['openFile'], filters })
        if (res.canceled || !res.filePaths[0]) return null
        const rel = ws.importTemplateAsset(id, res.filePaths[0], kind)
        return kind === 'font'
          ? { relativePath: rel.relativePath, previewUrl: assetUrl('template', [id, rel.relativePath]) }
          : { relativePath: rel.relativePath, previewUrl: assetUrl('template', [id, rel.relativePath]) }
      })
  )

  /* -------------------------------- videos ------------------------------- */
  ipcMain.handle('videos:list', () => guard(logger, 'ipc:videos.list', () => ws.listVideos()))

  ipcMain.handle('videos:create', (_e, templateId: string, name?: string) =>
    guard(logger, 'ipc:videos.create', () => {
      const created = ws.createVideo(templateId, name)
      ws.setLastOpened({ kind: 'video', id: created.instance.id })
      return created
    })
  )

  ipcMain.handle('videos:open', (_e, id: string) =>
    guard(logger, 'ipc:videos.open', () => {
      ws.setLastOpened({ kind: 'video', id })
      return ws.openVideo(id)
    })
  )

  ipcMain.handle('videos:autosave', (_e, raw: unknown) =>
    guard(logger, 'ipc:videos.autosave', () => {
      const parsed = VideoInstanceSchema.safeParse(raw)
      if (!parsed.success) {
        throw Object.assign(new Error('Autosave rejected: the video data is invalid.'), {
          code: 'I_FORMAT',
          detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
        })
      }
      return ws.autosaveVideo(parsed.data)
    })
  )

  ipcMain.handle('videos:rename', (_e, id: string, name: string) =>
    guard(logger, 'ipc:videos.rename', () => {
      ws.videos.rename(id, String(name).trim() || 'Untitled video')
      return true as const
    })
  )

  ipcMain.handle('videos:duplicate', (_e, id: string) =>
    guard(logger, 'ipc:videos.duplicate', () => ws.videos.duplicate(id))
  )

  ipcMain.handle('videos:remove', (_e, id: string) =>
    guard(logger, 'ipc:videos.remove', async () => {
      await ws.deleteVideo(id)
      return true as const
    })
  )

  ipcMain.handle('videos:update-design', (_e, id: string) =>
    guard(logger, 'ipc:videos.updateDesign', () => ws.updateDesign(id))
  )

  ipcMain.handle('videos:validate', (_e, raw: unknown) =>
    guard(logger, 'ipc:videos.validate', () => {
      const parsed = VideoInstanceSchema.safeParse(raw)
      if (!parsed.success) throw Object.assign(new Error('Invalid video data.'), { code: 'I_FORMAT' })
      return ws.validateInstance(parsed.data)
    })
  )

  /* -------------------------------- media -------------------------------- */
  const mediaFilters = [{ name: 'Media', extensions: [...VIDEO_EXTENSIONS, ...IMAGE_EXTENSIONS] }]

  ipcMain.handle('media:import-dialog', () =>
    guard(logger, 'ipc:media.importDialog', async () => {
      const res = await dialog.showOpenDialog({
        title: 'Import videos or images',
        properties: ['openFile', 'multiSelections'],
        filters: mediaFilters
      })
      if (res.canceled || res.filePaths.length === 0) return { assets: [], rejected: [] }
      return ws.importMedia(res.filePaths)
    })
  )

  ipcMain.handle('media:import-paths', (_e, paths: unknown) =>
    guard(logger, 'ipc:media.importPaths', () => {
      if (!Array.isArray(paths)) throw new Error('Expected a list of file paths.')
      const clean = paths
        .filter((p): p is string => typeof p === 'string')
        .map((p) => path.normalize(p))
        .filter((p) => path.isAbsolute(p) && fs.existsSync(p))
      if (!clean.length) return { assets: [], rejected: [] }
      return ws.importMedia(clean)
    })
  )

  ipcMain.handle('media:get', (_e, key: string) => guard(logger, 'ipc:media.get', () => ws.media.get(key)))

  ipcMain.handle('media:regenerate-thumbnail', (_e, key: string) =>
    guard(logger, 'ipc:media.regenerate', () => ws.regenerateThumbnail(key))
  )

  ipcMain.handle('media:check-slots', (_e, slots: unknown) =>
    guard(logger, 'ipc:media.checkSlots', () => {
      if (!Array.isArray(slots)) return {}
      return ws.checkSlots(slots as Slot[])
    })
  )

  /* -------------------------------- render ------------------------------- */
  ipcMain.handle(
    'render:start',
    (_e, req: { instance: VideoInstance; outputDir: string; fileName: string }) =>
      guard(logger, 'ipc:render.start', async () => {
        const parsed = VideoInstanceSchema.safeParse(req?.instance)
        if (!parsed.success) throw Object.assign(new Error('Invalid video data.'), { code: 'I_FORMAT' })
        if (ws.renderBusy) return fail('E_RENDER_BUSY', 'An export is already running.')
        const outputDir = typeof req.outputDir === 'string' && req.outputDir ? req.outputDir : ws.settings.get().outputDir
        const fileName = String(req.fileName ?? '').trim() || parsed.data.name
        ws.setLastOpened({ kind: 'video', id: parsed.data.id })
        const started = await ws.startRender(
          { instance: parsed.data, outputDir, fileName },
          {
            onProgress: (p: RenderProgressEvent) => send('render:progress', p),
            onDone: (d) => send('render:done', d),
            onError: (e) => send('render:error', e),
            onCancelled: () => send('render:cancelled', { jobId: '' })
          }
        )
        return { jobId: started.jobId }
      })
  )

  ipcMain.handle('app:quit', () => {
    app.quit()
    return { ok: true }
  })

  ipcMain.handle('render:cancel', (_e, jobId: string) =>
    guard(logger, 'ipc:render.cancel', () => ws.cancelRender(jobId))
  )

  /* --------------------------- url helpers ------------------------------ */
  ipcMain.handle('urls:template', (_e, id: string, rel: string, version?: string) =>
    assetUrl('template', [id, rel], version)
  )
  ipcMain.handle('urls:video', (_e, id: string, rel: string, version?: string) =>
    assetUrl('video', [id, rel], version)
  )
  ipcMain.handle('urls:media', (_e, key: string, rel: string, version?: string) =>
    assetUrl('media', [key, rel], version)
  )

  void TemplateSchema
  void BrowserWindow
}
