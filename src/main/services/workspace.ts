import fs from 'node:fs'
import path from 'node:path'
import type { AppSettings, ElementKey, Issue, MediaAsset, Template, VideoInstance } from '@shared/schema'
import type {
  AppInfo,
  ImportResult,
  OpenedTemplate,
  OpenedVideo,
  RenderErrorEvent,
  RenderProgressEvent,
  TemplateSummary,
  VideoSummary
} from '@shared/ipc'
import { validateInstance } from '@shared/validate'
import { BUNDLED_FACES } from '@shared/fonts'
import {
  buildBackgroundSpec,
  buildForegroundSpec,
  scaleDesign,
  setMeasuringContext,
  type OverlaySpec
} from '@shared/overlaySpec'
import { createStarterTemplate } from '@shared/defaults'
import { resolveVideo } from '@shared/resolve'
import { ensureDirs, isWritable, resolveAppPaths, type AppPaths } from '../paths'
import { Logger } from './logger'
import { SettingsStore } from './settingsStore'
import { TemplateStore } from './templateStore'
import { VideoStore } from './videoStore'
import { MediaService } from './mediaService'
import { RenderService } from './renderService'
import { assetUrl } from './assetUrl'
import { FfmpegError, getCapabilities, locateFfmpeg, probeVersion, type FfmpegPaths, type FfmpegStatus } from './ffmpeg'
import { registerFonts, rasterizeSpec, rasterizeWithAlphaFallback } from './rasterizer'
import { dirSize, listDirs, rmSafe, statSafe } from './fsx'
import { sanitizeFileName } from '../render/fileNaming'

export interface WorkspaceOptions {
  userData: string
  resourcesDir: string
  isPackaged: boolean
  version: string
  /** Electron-specific side effects; omitted in the headless harness. */
  shell?: {
    trashItem(p: string): Promise<void>
    openPath(p: string): Promise<string>
    showItemInFolder(p: string): void
  }
  onMediaUpdated?: (asset: MediaAsset) => void
}

export class Workspace {
  readonly paths: AppPaths
  readonly logger: Logger
  readonly settings: SettingsStore
  readonly templates: TemplateStore
  readonly videos: VideoStore
  readonly media: MediaService
  readonly render: RenderService
  private ffmpegStatus: FfmpegStatus | null = null
  private fontsRegistered = false

  constructor(private readonly opts: WorkspaceOptions) {
    this.paths = resolveAppPaths({
      userData: opts.userData,
      resourcesDir: opts.resourcesDir,
      isPackaged: opts.isPackaged
    })
    ensureDirs(this.paths)
    this.logger = new Logger(this.paths.appLog)
    this.settings = new SettingsStore(this.paths.settingsFile, this.logger)
    this.templates = new TemplateStore({
      templatesDir: this.paths.templatesDir,
      starterDir: this.paths.starterDir,
      fontsDir: this.paths.fontsDir,
      logger: this.logger,
      assetUrl: (id, rel, version) => assetUrl('template', [id, rel], version)
    })
    this.videos = new VideoStore({
      videosDir: this.paths.videosDir,
      templatesDir: this.paths.templatesDir,
      logger: this.logger,
      assetUrl: (videoId, rel, version, mediaKey?: string) =>
        mediaKey
          ? assetUrl('media', [mediaKey, 'thumb.jpg'], version)
          : rel
            ? assetUrl('video', [videoId, rel], version)
            : assetUrl('video', [videoId], version)
    })
    this.media = new MediaService({
      cacheDir: this.paths.cacheDir,
      ffmpeg: () => this.ffmpegPaths(),
      logger: this.logger,
      onUpdated: (asset) => this.opts.onMediaUpdated?.(asset)
    })
    this.render = new RenderService()
    this.initFonts()
    this.initMeasuring()
  }

  /* ------------------------------- startup -------------------------------- */

  private initFonts(): void {
    if (this.fontsRegistered) return
    const faces = BUNDLED_FACES.map((spec) => ({
      spec,
      absPath: path.join(this.paths.fontsDir, spec.file)
    }))
    // imported fonts from every template become available to both engines
    for (const id of listDirs(this.paths.templatesDir)) {
      const dir = path.join(this.paths.templatesDir, id, 'assets', 'fonts')
      let files: string[] = []
      try {
        files = fs.readdirSync(dir)
      } catch {
        continue
      }
      for (const file of files) {
        if (!/\.(ttf|otf|woff2?)$/i.test(file)) continue
        const family = path.basename(file, path.extname(file)).replace(/[_-]+/g, ' ')
        faces.push({ spec: { family, weight: 400, file }, absPath: path.join(dir, file) })
      }
    }
    registerFonts(faces)
    this.fontsRegistered = true
  }

  private initMeasuring(): void {
    // Skia measuring context used by the shared layout module (same metrics as Chromium)
    // Imported lazily to keep this module usable in environments without canvas.
    const { createCanvas } = require('@napi-rs/canvas') as typeof import('@napi-rs/canvas')
    const ctx = createCanvas(1, 1).getContext('2d')
    setMeasuringContext({
      measureText: (t: string) => ctx.measureText(t),
      set font(v: string) {
        ctx.font = v
      },
      get font() {
        return ctx.font
      }
    })
  }

  private ffmpegPaths(): FfmpegPaths | null {
    const found = locateFfmpeg({
      override: this.settings.get().ffmpegPathOverride,
      bundledDirs: [this.paths.binDir, path.join(process.cwd(), 'resources', 'bin')]
    })
    if (!found) return null
    if (!this.ffmpegStatus) this.ffmpegStatus = probeVersion(found)
    return found
  }

  refreshFfmpeg(): FfmpegStatus {
    const found = locateFfmpeg({
      override: this.settings.get().ffmpegPathOverride,
      bundledDirs: [this.paths.binDir, path.join(process.cwd(), 'resources', 'bin')]
    })
    this.ffmpegStatus = found
      ? probeVersion(found)
      : {
          ok: false,
          ffmpegPath: null,
          ffprobePath: null,
          version: null,
          error: 'FFmpeg was not found. Reinstall the app or locate ffmpeg.exe.',
          source: null
        }
    this.logger.info('ffmpeg', this.ffmpegStatus.ok ? `ok: ${this.ffmpegStatus.version}` : 'unavailable', this.ffmpegStatus.error)
    return this.ffmpegStatus
  }

  /** §22.1 / §23 / §24 — boot-time housekeeping (after the window is shown). */
  bootCleanup(): { interruptedRenders: string[]; cacheRemoved: number; seeded: boolean } {
    const interrupted: string[] = []
    let entries: string[] = []
    try {
      entries = fs.readdirSync(this.paths.tempDir)
    } catch {
      entries = []
    }
    for (const entry of entries) {
      if (!entry.startsWith('render-')) continue
      const dir = path.join(this.paths.tempDir, entry)
      const jobFile = path.join(dir, 'job.json')
      try {
        const job = JSON.parse(fs.readFileSync(jobFile, 'utf8')) as { partialPath?: string; outputPath?: string }
        if (job.partialPath) rmSafe(job.partialPath)
        if (job.outputPath && fs.existsSync(job.outputPath)) {
          // a renamed output is complete, keep it
        }
        interrupted.push(job.outputPath ?? entry)
      } catch {
        interrupted.push(entry)
      }
      rmSafe(dir)
    }
    // orphan .partial files directly inside the temp dir
    try {
      for (const f of fs.readdirSync(this.paths.tempDir)) if (f.endsWith('.partial')) rmSafe(path.join(this.paths.tempDir, f))
    } catch {
      /* ignore */
    }
    const referenced = this.videos.referencedAssetKeys()
    const { removed } = this.media.cleanupCache(referenced)
    const seeded = this.settings.get().startersSeeded ? false : this.templates.seedStarter()
    if (seeded) this.settings.update({ startersSeeded: true })
    return { interruptedRenders: interrupted, cacheRemoved: removed, seeded }
  }

  info(): AppInfo {
    const status = this.ffmpegStatus ?? this.refreshFfmpeg()
    return {
      version: this.opts.version,
      platform: process.platform,
      ffmpeg: {
        ok: status.ok,
        version: status.version,
        error: status.error,
        source: status.source,
        path: status.ffmpegPath
      },
      settings: this.settings.get(),
      dataDir: this.paths.dataDir,
      outputDir: this.settings.get().outputDir,
      fonts: this.templates.availableFonts(),
      isDev: !this.opts.isPackaged
    }
  }

  ffmpegCapabilities(): { modernFpsMode: boolean; version: string } | null {
    const paths = this.ffmpegPaths()
    if (!paths) return null
    const caps = getCapabilities(paths.ffmpeg)
    return { modernFpsMode: caps.modernFpsMode, version: caps.version }
  }

  /* ------------------------------- templates ------------------------------- */

  listTemplates(): TemplateSummary[] {
    return this.templates.list()
  }

  async createTemplate(input: { name: string; width: number; height: number }): Promise<OpenedTemplate> {
    const created = this.templates.create(input)
    await this.writeTemplateThumbnail(created.template)
    return this.templates.open(created.template.id)
  }

  openTemplate(id: string): OpenedTemplate {
    return this.templates.open(id)
  }

  async saveTemplate(template: Template): Promise<{ template: Template; issues: Issue[]; thumbUrl: string | null }> {
    const result = this.templates.save(template)
    if (result.issues.some((i) => i.severity === 'error')) {
      return { template: result.template, issues: result.issues, thumbUrl: this.templates.thumbUrl(template.id) }
    }
    await this.writeTemplateThumbnail(result.template)
    return {
      template: result.template,
      issues: result.issues,
      thumbUrl: this.templates.thumbUrl(template.id, result.template.updatedAt)
    }
  }

  saveTemplateDraft(template: Template): void {
    this.templates.saveDraft(template)
  }

  duplicateTemplate(id: string): TemplateSummary {
    return this.templates.duplicate(id)
  }

  async deleteTemplate(id: string): Promise<void> {
    const dir = path.join(this.paths.templatesDir, id)
    if (this.opts.shell) {
      await this.opts.shell.trashItem(dir)
    } else {
      rmSafe(dir)
    }
  }

  restoreTemplateBackup(id: string): OpenedTemplate {
    return this.templates.restoreBackup(id)
  }

  importTemplateAsset(id: string, sourcePath: string, kind: 'background' | 'decoration' | 'music' | 'font'): { relativePath: string } {
    const result = this.templates.importAsset(id, sourcePath, kind)
    if (kind === 'font') this.initFonts()
    return result
  }

  /** §13.4 — the template thumbnail is rendered from the same Stage/overlay code. */
  async writeTemplateThumbnail(template: Template): Promise<void> {
    try {
      const scale = 270 / template.canvas.width
      const design = scaleDesign(template, scale)
      const sample = this.sampleTexts(template)
      const assets = this.designAssets(template.id, template, 'template')
      const bgPng = await rasterizeSpec(buildBackgroundSpec(design, assets))
      const fgPng = await rasterizeSpec(buildForegroundSpec(design, sample, assets))
      const dir = path.join(this.paths.templatesDir, template.id)
      fs.mkdirSync(dir, { recursive: true })
      await composeThumbnail(bgPng, fgPng, path.join(dir, 'thumb.png'))
    } catch (err) {
      this.logger.warn('template', `thumbnail generation failed for ${template.id}`, String(err))
    }
  }

  private sampleTexts(template: Template): Record<'mainTitle' | 'rankNumber' | 'itemTitle' | 'itemSubtitle', string> {
    const direction = template.ranking.direction
    const count = template.slots.defaultCount
    const number = direction === 'countdown' ? count : 1
    const numeral =
      template.ranking.numerals === 'arabic-indic'
        ? String(number).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])
        : String(number)
    return {
      mainTitle: template.elements.mainTitle.text || template.name,
      rankNumber: template.ranking.format.replace(/\{nn\}/g, numeral.padStart(2, '0')).replace(/\{n\}/g, numeral),
      itemTitle: 'Sample item',
      itemSubtitle: 'نص تجريبي'
    }
  }

  designAssets(
    ownerId: string,
    design: Template,
    owner: 'template' | 'video'
  ): Record<string, string> {
    const dir =
      owner === 'template'
        ? path.join(this.paths.templatesDir, ownerId)
        : path.join(this.paths.videosDir, ownerId)
    const out: Record<string, string> = {}
    const add = (rel: string | null): void => {
      if (rel) out[rel] = path.join(dir, rel)
    }
    add(design.background.image)
    add(design.audio.music.file)
    for (const d of design.decorations) add(d.file)
    return out
  }

  /* -------------------------------- videos -------------------------------- */

  listVideos(): VideoSummary[] {
    return this.videos.list()
  }

  createVideo(templateId: string, name?: string): OpenedVideo {
    const snapshot = this.templates.readForSnapshot(templateId)
    if (snapshot.issues.some((i) => i.severity === 'error')) {
      throw Object.assign(new Error('This template is invalid and cannot be used.'), { code: 'E_TEMPLATE_INVALID' })
    }
    const instance = this.videos.createFromTemplate({
      template: snapshot.template,
      name,
      templateName: snapshot.template.name
    })
    // copy the design snapshot assets (§9.1)
    const targetAssets = this.videos.assetsDir(instance.instance.id)
    copyDirSafe(path.join(this.paths.templatesDir, templateId, 'assets'), targetAssets)
    const saved = this.videos.open(instance.instance.id)
    this.logger.info('video', `created ${saved.instance.id} from ${templateId}`)
    return saved
  }

  openVideo(id: string): OpenedVideo {
    return this.videos.open(id)
  }

  autosaveVideo(instance: VideoInstance): { savedAt: string } {
    return this.videos.autosave(instance)
  }

  async deleteVideo(id: string): Promise<void> {
    const dir = path.join(this.paths.videosDir, id)
    if (this.opts.shell) await this.opts.shell.trashItem(dir)
    else rmSafe(dir)
  }

  updateDesign(id: string): OpenedVideo {
    const opened = this.videos.open(id)
    const template = this.templates.readForSnapshot(opened.instance.source.templateId)
    if (template.issues.some((i) => i.severity === 'error')) {
      throw Object.assign(new Error('The source template is invalid.'), { code: 'E_TEMPLATE_INVALID' })
    }
    return this.videos.updateDesign(id, template.template)
  }

  /** §11.3 — full instance validation with media + filesystem facts. */
  validateInstance(instance: VideoInstance, opts: { forPreview?: boolean } = {}): Issue[] {
    const mediaInfo = this.media.checkSlots(instance.slots)
    const designDir = this.videos.assetsDir(instance.id)
    return validateInstance(instance, {
      forPreview: opts.forPreview,
      fonts: this.templates.availableFonts(),
      media: mediaInfo as never,
      fileExists: (p: string) => Boolean(statSafe(p)),
      assetExists: (rel: string) => fs.existsSync(path.join(designDir, rel))
    })
  }

  /* --------------------------------- media -------------------------------- */

  importMedia(paths: string[]): ImportResult {
    if (!this.ffmpegPaths()) {
      throw new FfmpegError('E_FFMPEG_MISSING', 'FFmpeg is unavailable, so media cannot be imported.')
    }
    const outcome = this.media.importPaths(paths)
    return { assets: outcome.assets, rejected: outcome.rejected }
  }

  checkSlots(slots: VideoInstance['slots']): Record<string, unknown> {
    return this.media.checkSlots(slots)
  }

  regenerateThumbnail(key: string): MediaAsset {
    return this.media.regenerateThumbnail(key)
  }

  /* ----------------------------- test surface ----------------------------- */

  /**
   * §15.2 — rasterize a foreground overlay through the real, alpha-checked path.
   * Exposed for the golden tests so they exercise the same code as Export.
   */
  rasterizeWithFallback(spec: OverlaySpec): Promise<Buffer> {
    return rasterizeWithAlphaFallback(spec)
  }

  /** Composite background + foreground exactly like a rendered frame (golden tests). */
  async composeOverlayForTest(
    design: Template,
    texts: Record<ElementKey, string>
  ): Promise<Buffer> {
    const assets = this.designAssets(design.id, design, 'template')
    const bg = await rasterizeSpec(buildBackgroundSpec(design, assets))
    const fg = await rasterizeWithAlphaFallback(buildForegroundSpec(design, texts, assets))
    const { createCanvas, loadImage } = require('@napi-rs/canvas') as typeof import('@napi-rs/canvas')
    const bgImg = await loadImage(bg)
    const fgImg = await loadImage(fg)
    const canvas = createCanvas(bgImg.width, bgImg.height)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(bgImg, 0, 0)
    ctx.drawImage(fgImg, 0, 0)
    return canvas.toBuffer('image/png')
  }

  /* -------------------------------- export -------------------------------- */

  /** Overlay producer injected by the app (Chromium capture). Skia is the fallback. */
  private overlayRenderer: ((spec: OverlaySpec) => Promise<{ png: Buffer; via: string }>) | null = null

  setOverlayCapture(fn: (spec: OverlaySpec, onFallback?: (reason: string) => void) => Promise<{ png: Buffer; via: string }>): void {
    this.overlayRenderer = (spec) =>
      fn(spec, (reason) => this.logger.warn('render', `chromium overlay capture fell back to Skia: ${reason}`))
  }

  private currentJob:
    | {
        instance: VideoInstance
        outputDir: string
        fileName: string
        controller: AbortController
        jobId: string
      }
    | null = null

  async startRender(
    req: { instance: VideoInstance; outputDir: string; fileName: string },
    hooks: {
      onProgress?: (e: RenderProgressEvent) => void
      onDone?: (e: { outputPath: string; durationSec: number; elapsedMs: number }) => void
      onError?: (e: RenderErrorEvent) => void
      onCancelled?: () => void
    }
  ): Promise<{ jobId: string; completion: Promise<{ outputPath: string; durationSec: number; elapsedMs: number }> }> {
    if (this.currentJob) {
      throw new FfmpegError('E_RENDER_BUSY', 'Another export is already running.')
    }
    const ffmpeg = this.ffmpegPaths()
    if (!ffmpeg) throw new FfmpegError('E_FFMPEG_MISSING', 'FFmpeg is unavailable, so export is disabled.')

    const issues = this.validateInstance(req.instance)
    const errors = issues.filter((i) => i.severity === 'error')
    if (errors.length) {
      throw new FfmpegError('E_VALIDATION', errors[0].message, errors.map((e) => `${e.path}: ${e.message}`).join('\n'))
    }

    const resolved = resolveVideo(
      req.instance,
      Object.fromEntries(
        Object.entries(this.media.checkSlots(req.instance.slots)).map(([k, v]) => [
          k,
          { durationSec: (v as { durationSec?: number }).durationSec ?? 0 }
        ])
      )
    )

    const jobId = `job-${Date.now()}`
    const controller = new AbortController()
    const logPath = path.join(this.paths.logsDir, `render-${jobId}.log`)
    this.currentJob = { instance: req.instance, outputDir: req.outputDir, fileName: req.fileName, controller, jobId }
    const jobDir = path.join(this.paths.tempDir, `render-${jobId}`)
    fs.mkdirSync(jobDir, { recursive: true })
    const outputPath = path.join(req.outputDir, `${sanitizeFileName(req.fileName, resolved.name)}.mp4`)
    fs.writeFileSync(
      path.join(jobDir, 'job.json'),
      JSON.stringify({ jobId, instanceId: req.instance.id, outputPath, partialPath: `${outputPath}.partial` }, null, 2)
    )

    // disk space check (§23)
    const need = estimateDiskNeed(resolved.totalDuration)
    const outputFree = freeSpace(req.outputDir)
    if (outputFree !== null && outputFree < need.output) {
      this.currentJob = null
      throw new FfmpegError(
        'E_DISK_SPACE',
        `Not enough disk space in the output folder (need ${formatMb(need.output)}, available ${formatMb(outputFree)}).`
      )
    }

    this.media.pauseProxy(true)
    // The returned promise settles with the produced file. One export at a time
    // (§26 AC-E5), and the caller can await completion instead of racing hooks.
    const completion = this.render
      .render({
        instance: req.instance,
        media: this.mediaMap(req.instance),
        designDir: this.videos.assetsDir(req.instance.id),
        outputDir: req.outputDir,
        fileName: req.fileName,
        tempRoot: jobDir,
        ffmpeg,
        renderOverlay: this.overlayRenderer ?? undefined,
        signal: controller.signal,
        logPath,
        onProgress: (p) => hooks.onProgress?.(p)
      })
      // the job must be released *before* the result is announced, otherwise an
      // immediate "export again" would hit E_RENDER_BUSY
      .finally(() => {
        this.currentJob = null
        this.media.pauseProxy(false)
        rmSafe(jobDir)
      })
      .then((result) => {
        hooks.onDone?.(result)
        return result
      })
      .catch((err: unknown) => {
        const e = err as FfmpegError
        if (e.code === 'E_CANCELLED') {
          hooks.onCancelled?.()
        } else {
          this.logger.error('render', e.message ?? 'render failed', e.detail)
          hooks.onError?.({
            code: e.code ?? 'E_FFMPEG_FAILED',
            message: e.message ?? 'Export failed.',
            detail: e.detail,
            logPath
          })
        }
        throw err
      })
    return { jobId, completion }
  }

  /** The job id of the running export (null when idle) — used by the IPC cancel path. */
  currentJobId(): string | null {
    return this.currentJob?.jobId ?? null
  }

  cancelRender(jobId: string): boolean {
    if (!this.currentJob || this.currentJob.jobId !== jobId) return false
    this.currentJob.controller.abort()
    this.render.cancel()
    return true
  }

  get renderBusy(): boolean {
    return this.currentJob !== null
  }

  /* ------------------------------- settings ------------------------------- */

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const next = this.settings.update(patch)
    if ('ffmpegPathOverride' in patch) this.refreshFfmpeg()
    return next
  }

  setLastOpened(lastOpened: AppSettings['lastOpened']): void {
    this.settings.update({ lastOpened })
  }

  /* --------------------------------- shell -------------------------------- */

  async openPath(target: string): Promise<void> {
    if (this.opts.shell) {
      const res = await this.opts.shell.openPath(target)
      if (res) throw new Error(res)
      return
    }
    throw new Error('Opening files is only available in the desktop app.')
  }

  showInFolder(target: string): void {
    this.opts.shell?.showItemInFolder(target)
  }

  /** Starter template materialised on disk (used by tools/tests). */
  starterTemplate(): Template {
    return createStarterTemplate('tpl_starter')
  }

  /* -------------------------------- helpers ------------------------------- */

  mediaPath(assetKey: string): string | null {
    const asset = this.media.get(assetKey)
    return asset?.sourcePath ?? null
  }

  /** Absolute path for every slot's media (render input map). */
  mediaMap(instance: VideoInstance): Record<string, { durationSec: number; path: string; hasAudio: boolean }> {
    const out: Record<string, { durationSec: number; path: string; hasAudio: boolean }> = {}
    for (const slot of instance.slots) {
      if (!slot.media) continue
      const asset = this.media.get(slot.media.assetKey)
      if (asset) {
        out[slot.media.assetKey] = {
          durationSec: asset.durationSec,
          path: asset.sourcePath,
          hasAudio: asset.hasAudio
        }
      }
    }
    return out
  }

  readLog(tailLines = 400): string {
    try {
      return fs
        .readFileSync(this.paths.appLog, 'utf8')
        .split('\n')
        .slice(-tailLines)
        .join('\n')
    } catch {
      return ''
    }
  }

  logTail(file: string, lines = 200): string {
    return this.readLogFile(file, lines)
  }

  private readLogFile(file: string, lines: number): string {
    try {
      return fs.readFileSync(file, 'utf8').split('\n').slice(-lines).join('\n')
    } catch {
      return ''
    }
  }

  readonly isValidDataDir = (): boolean => isWritable(this.paths.dataDir)
}

function copyDirSafe(src: string, dest: string): void {
  if (!fs.existsSync(src)) {
    fs.mkdirSync(dest, { recursive: true })
    return
  }
  fs.mkdirSync(dest, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name)
    const to = path.join(dest, entry.name)
    if (entry.isDirectory()) copyDirSafe(from, to)
    else fs.copyFileSync(from, to)
  }
}

async function composeThumbnail(bgPng: Buffer, fgPng: Buffer, out: string): Promise<void> {
  const { createCanvas, loadImage } = require('@napi-rs/canvas') as typeof import('@napi-rs/canvas')
  const bg = await loadImage(bgPng)
  const fg = await loadImage(fgPng)
  const canvas = createCanvas(bg.width, bg.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bg, 0, 0)
  ctx.drawImage(fg, 0, 0)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, canvas.toBuffer('image/png'))
}

function estimateDiskNeed(totalDuration: number): { temp: number; output: number } {
  const mb = 1024 * 1024
  return {
    temp: totalDuration * 6 * mb + 500 * mb,
    output: totalDuration * 2 * mb + 200 * mb
  }
}

function freeSpace(dir: string): number | null {
  try {
    fs.mkdirSync(dir, { recursive: true })
    const stat = fs.statfsSync(dir)
    return stat.bavail * stat.bsize
  } catch {
    return null
  }
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`
}

export { dirSize }
