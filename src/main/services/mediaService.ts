import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { MediaAsset } from '@shared/schema'
import { MediaAssetSchema } from '@shared/schema'
import { FfmpegError, probeFile, runSync, type FfmpegPaths, type ProbeResult, type ProbeStream } from './ffmpeg'
import { buildProxyArgs, buildThumbnailArgs } from '../render/buildArgs'
import { readJson, statSafe, tryReadJson, writeJsonAtomic } from './fsx'
import type { Logger } from './logger'

import { VIDEO_EXTENSIONS as VIDEO_EXT, IMAGE_EXTENSIONS as IMAGE_EXT } from './assetUrl'
const UNSUPPORTED_EXT = ['gif', 'heic', 'heif', 'dng', 'cr2', 'nef', 'arw', 'mp3', 'wav', 'm4a', 'flac', 'ogg']

export interface MediaServiceDeps {
  cacheDir: string
  ffmpeg: () => FfmpegPaths | null
  logger: Logger
  onUpdated: (asset: MediaAsset) => void
}

export interface ImportOutcome {
  assets: MediaAsset[]
  rejected: { path: string; code: string; message: string }[]
}

export class MediaService {
  private queue: string[] = []
  private running = new Set<string>()
  private paused = false
  private assets = new Map<string, MediaAsset>()

  constructor(private readonly deps: MediaServiceDeps) {}

  cacheDirFor(key: string): string {
    return path.join(this.deps.cacheDir, 'media', key)
  }

  thumbPath(key: string): string {
    return path.join(this.cacheDirFor(key), 'thumb.jpg')
  }

  proxyPath(key: string): string {
    return path.join(this.cacheDirFor(key), 'proxy.mp4')
  }

  infoPath(key: string): string {
    return path.join(this.cacheDirFor(key), 'info.json')
  }

  /** Stable cache key: hash(absolute path | size | mtime) — §12 MediaAsset.key. */
  static keyFor(absPath: string, size: number, mtimeMs: number): string {
    return crypto
      .createHash('sha1')
      .update(`${absPath}|${size}|${Math.round(mtimeMs)}`)
      .digest('hex')
      .slice(0, 16)
  }

  get(key: string): MediaAsset | null {
    const inMemory = this.assets.get(key)
    if (inMemory) return inMemory
    const res = tryReadJson<unknown>(this.infoPath(key))
    if (!res.ok) return null
    const parsed = MediaAssetSchema.safeParse(res.data)
    if (!parsed.success) return null
    this.assets.set(key, parsed.data)
    return parsed.data
  }

  /** §13.2 — validate and describe a file; throws FfmpegError with a §25 code. */
  inspect(absPath: string): MediaAsset {
    const ff = this.deps.ffmpeg()
    if (!ff) throw new FfmpegError('E_FFMPEG_MISSING', 'FFmpeg is not available, so media cannot be imported.')
    const ext = path.extname(absPath).slice(1).toLowerCase()
    if (UNSUPPORTED_EXT.includes(ext)) {
      throw new FfmpegError(
        'E_MEDIA_UNSUPPORTED',
        `'${path.basename(absPath)}' is not supported. Supported: ${VIDEO_EXT.join(', ')} and ${IMAGE_EXT.join(', ')}.`
      )
    }
    const stat = statSafe(absPath)
    if (!stat || !stat.isFile()) {
      throw new FfmpegError('E_MEDIA_UNREADABLE', `'${path.basename(absPath)}' was not found.`)
    }
    if (stat.size === 0) {
      throw new FfmpegError('E_MEDIA_UNREADABLE', `'${path.basename(absPath)}' is empty (0 bytes).`)
    }
    let probe: ProbeResult
    try {
      probe = probeFile(ff.ffprobe, absPath)
    } catch (err) {
      throw new FfmpegError(
        'E_MEDIA_UNREADABLE',
        `'${path.basename(absPath)}' cannot be read — the file may be corrupt.`,
        (err as Error).message
      )
    }
    const video = probe.streams.find((s) => s.codec_type === 'video')
    if (!video) {
      throw new FfmpegError(
        'E_MEDIA_UNSUPPORTED',
        `'${path.basename(absPath)}' has no video stream.`
      )
    }
    const isImageExt = IMAGE_EXT.includes(ext)
    const isImageCodec = ['png', 'mjpeg', 'webp', 'bmp', 'tiff'].includes(video.codec_name ?? '')
    const kind: 'video' | 'image' = isImageExt || isImageCodec ? 'image' : 'video'

    const durationSec = kind === 'image' ? 0 : readDuration(probe, video)
    if (kind === 'video' && !durationSec) {
      throw new FfmpegError(
        'E_MEDIA_UNSUPPORTED',
        `The duration of '${path.basename(absPath)}' could not be determined.`
      )
    }
    if (kind === 'video' && durationSec < 0.5) {
      throw new FfmpegError(
        'E_MEDIA_TOO_SHORT',
        `'${path.basename(absPath)}' is only ${durationSec.toFixed(2)}s long (minimum 0.5s).`
      )
    }

    const { width, height } = displaySize(video)
    const fpsInfo = readFps(video)
    const audio = probe.streams.find((s) => s.codec_type === 'audio')
    const pixFmt = video.pix_fmt ?? null
    const isHdr =
      ['smpte2084', 'arib-std-b67'].includes(video.color_transfer ?? '') ||
      /10le|12le/.test(pixFmt ?? '')

    // §13.2 — at least one decodable frame (this also validates the thumbnail path)
    const key = MediaService.keyFor(absPath, stat.size, stat.mtimeMs)
    fs.mkdirSync(this.cacheDirFor(key), { recursive: true })
    const thumb = this.generateThumbnail({
      key,
      input: absPath,
      kind,
      durationSec,
      ffmpegPath: ff.ffmpeg
    })
    if (!thumb.ok) {
      if (kind === 'video') {
        throw new FfmpegError(
          'E_MEDIA_UNREADABLE',
          `'${path.basename(absPath)}' cannot be decoded.`,
          thumb.error
        )
      }
    }

    const warnings: string[] = []
    if (kind === 'video' && durationSec > 900) warnings.push('Long source: preview preparation may take a while.')
    if (kind === 'video' && Math.max(width, height) >= 3840)
      warnings.push('4K source: preview preparation may take a while.')
    if (isHdr) warnings.push('HDR/10-bit source: colours may look flat (no tone mapping in v1).')
    if (fpsInfo.isVfr) warnings.push('Variable frame rate source: output is converted to constant frame rate.')

    const asset: MediaAsset = {
      key,
      sourcePath: absPath,
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      kind,
      durationSec,
      width,
      height,
      fps: fpsInfo.fps,
      isVfr: fpsInfo.isVfr,
      hasAudio: Boolean(audio),
      videoCodec: video.codec_name ?? null,
      audioCodec: audio?.codec_name ?? null,
      pixelFormat: pixFmt,
      isHdr,
      thumbPath: thumb.ok ? this.thumbPath(key) : null,
      thumbStatus: thumb.ok ? 'ready' : 'failed',
      proxyPath: null,
      proxyStatus: kind === 'video' ? 'pending' : 'ready',
      status: 'ok',
      warnings
    }
    this.saveAsset(asset)
    if (kind === 'video') this.enqueueProxy(key)
    return asset
  }

  /** §13.2/13.4 — probe a drop of many files, never throwing for a single bad file. */
  importPaths(paths: string[]): ImportOutcome {
    const assets: MediaAsset[] = []
    const rejected: ImportOutcome['rejected'] = []
    for (const p of paths) {
      try {
        const existing = this.getCachedIfUnchanged(p)
        const asset = existing ?? this.inspect(p)
        if (asset.status !== 'ok') {
          rejected.push({ path: p, code: 'E_MEDIA_UNREADABLE', message: `'${path.basename(p)}' cannot be used.` })
          continue
        }
        if (asset.thumbStatus !== 'ready') this.generateThumbnailFor(asset)
        assets.push(asset)
        this.deps.onUpdated(asset)
      } catch (err) {
        const e = err as FfmpegError
        const code = e.code ?? 'E_MEDIA_UNREADABLE'
        rejected.push({ path: p, code, message: e.message ?? String(err) })
        this.deps.logger.warn('media', `rejected ${p}`, e.detail ?? e.message)
      }
    }
    return { assets, rejected }
  }

  /** Re-probe cached assets for a list of slots; missing files are surfaced (§13.6). */
  checkSlots(
    slots: { media: { path: string; assetKey: string } | null }[]
  ): Record<string, { status: string; durationSec?: number; hasAudio?: boolean; isHdr?: boolean; proxyStatus?: string; kind?: string }> {
    const out: Record<string, { status: string; durationSec?: number; hasAudio?: boolean; isHdr?: boolean; proxyStatus?: string; kind?: string }> = {}
    for (const slot of slots) {
      if (!slot.media) continue
      const { path: abs, assetKey } = slot.media
      const stat = statSafe(abs)
      const cached = this.get(assetKey)
      if (!stat) {
        out[assetKey] = { status: 'missing', durationSec: cached?.durationSec, kind: cached?.kind }
        continue
      }
      if (cached && (cached.size !== stat.size || Math.round(cached.mtimeMs) !== Math.round(stat.mtimeMs))) {
        out[assetKey] = { status: 'missing', durationSec: cached.durationSec, kind: cached.kind }
        continue
      }
      if (!cached) {
        out[assetKey] = { status: 'unreadable' }
        continue
      }
      if (cached.proxyStatus === 'pending') this.enqueueProxy(assetKey)
      out[assetKey] = {
        status: cached.status,
        durationSec: cached.durationSec,
        hasAudio: cached.hasAudio,
        isHdr: cached.isHdr,
        proxyStatus: cached.proxyStatus,
        kind: cached.kind
      }
    }
    return out
  }

  regenerateThumbnail(key: string): MediaAsset {
    const asset = this.get(key)
    if (!asset) throw new FfmpegError('E_MEDIA_UNKNOWN', 'Unknown media asset.')
    this.generateThumbnailFor(asset, true)
    const updated = this.get(key)
    if (!updated) throw new FfmpegError('E_MEDIA_UNKNOWN', 'Unknown media asset.')
    this.deps.onUpdated(updated)
    return updated
  }

  generateThumbnailFor(asset: MediaAsset, force = false): void {
    const ff = this.deps.ffmpeg()
    if (!ff) return
    if (!force && asset.thumbStatus === 'ready' && fs.existsSync(this.thumbPath(asset.key))) return
    const res = this.generateThumbnail({
      key: asset.key,
      input: asset.sourcePath,
      kind: asset.kind,
      durationSec: asset.durationSec,
      ffmpegPath: ff.ffmpeg
    })
    asset.thumbStatus = res.ok ? 'ready' : 'failed'
    asset.thumbPath = res.ok ? this.thumbPath(asset.key) : null
    this.saveAsset(asset)
    if (!res.ok) this.deps.logger.warn('media', `thumbnail failed for ${asset.sourcePath}`, res.error)
  }

  private generateThumbnail(opts: {
    key: string
    input: string
    kind: 'video' | 'image'
    durationSec: number
    ffmpegPath: string
  }): { ok: boolean; error?: string } {
    const dir = this.cacheDirFor(opts.key)
    fs.mkdirSync(dir, { recursive: true })
    const out = this.thumbPath(opts.key)
    const seek =
      opts.kind === 'video' ? Math.min(1, Math.max(0, opts.durationSec * 0.1)) : 0
    const args = buildThumbnailArgs({
      input: opts.input,
      output: out,
      duration: opts.durationSec,
      kind: opts.kind,
      seek
    })
    const res = runSync(opts.ffmpegPath, args, 60_000)
    if (res.code !== 0 || !fs.existsSync(out) || fs.statSync(out).size === 0) {
      // second attempt: first frame (avoids a black opening frame where possible)
      const retry = runSync(
        opts.ffmpegPath,
        buildThumbnailArgs({ input: opts.input, output: out, duration: opts.durationSec, kind: opts.kind, seek: 0 }),
        60_000
      )
      if (retry.code !== 0) return { ok: false, error: res.stderr + retry.stderr }
    }
    return { ok: true }
  }

  /* ------------------------------ proxy queue ------------------------------ */

  enqueueProxy(key: string): void {
    const asset = this.get(key)
    if (!asset || asset.kind !== 'video') return
    if (asset.proxyStatus === 'ready' && fs.existsSync(this.proxyPath(key))) return
    if (this.queue.includes(key) || this.running.has(key)) return
    this.queue.push(key)
    this.pump()
  }

  pauseProxy(paused: boolean): void {
    this.paused = paused
    if (!paused) this.pump()
  }

  private pump(): void {
    if (this.paused) return
    while (this.running.size < 2 && this.queue.length) {
      const key = this.queue.shift()!
      this.running.add(key)
      void this.buildProxy(key).finally(() => {
        this.running.delete(key)
        this.pump()
      })
    }
  }

  private async buildProxy(key: string): Promise<void> {
    const asset = this.get(key)
    const ff = this.deps.ffmpeg()
    if (!asset || !ff) return
    const out = this.proxyPath(key)
    const args = buildProxyArgs({
      input: asset.sourcePath,
      output: out,
      trimStart: 0,
      duration: asset.durationSec
    })
    const started = Date.now()
    const res = await new Promise<{ code: number; stderr: string }>((resolve) => {
      import('node:child_process').then(({ spawn }) => {
        const child = spawn(ff.ffmpeg, args, { shell: false, windowsHide: true })
        let stderr = ''
        child.stderr.on('data', (d) => (stderr += String(d)))
        child.on('close', (code) => resolve({ code: code ?? -1, stderr }))
        child.on('error', (err) => resolve({ code: -1, stderr: String(err) }))
      })
    })
    const ok = res.code === 0 && fs.existsSync(out)
    asset.proxyStatus = ok ? 'ready' : 'failed'
    asset.proxyPath = ok ? out : null
    if (!ok) {
      this.deps.logger.warn('media', `proxy failed for ${asset.sourcePath}`, res.stderr.slice(-2000))
    } else {
      const speed = asset.durationSec / Math.max(0.001, (Date.now() - started) / 1000)
      this.deps.logger.info('media', `proxy ready (${speed.toFixed(1)}× realtime) ${asset.sourcePath}`)
    }
    this.saveAsset(asset)
    this.deps.onUpdated(asset)
  }

  /* ------------------------------- helpers -------------------------------- */

  private getCachedIfUnchanged(absPath: string): MediaAsset | null {
    const stat = statSafe(absPath)
    if (!stat) return null
    const key = MediaService.keyFor(absPath, stat.size, stat.mtimeMs)
    const cached = this.get(key)
    if (!cached) return null
    if (cached.thumbStatus !== 'ready' || !fs.existsSync(this.thumbPath(key))) {
      this.generateThumbnailFor(cached)
    }
    if (cached.kind === 'video' && cached.proxyStatus !== 'ready') this.enqueueProxy(key)
    return this.get(key)
  }

  saveAsset(asset: MediaAsset): void {
    this.assets.set(asset.key, asset)
    try {
      writeJsonAtomic(this.infoPath(asset.key), asset, { backup: false })
    } catch (err) {
      this.deps.logger.warn('media', `could not write asset info for ${asset.key}`, String(err))
    }
  }

  /** §13.4 — cache cleanup runs at boot only, keeping assets younger than 30 days. */
  cleanupCache(referenced: Set<string>): { removed: number } {
    const root = path.join(this.deps.cacheDir, 'media')
    let removed = 0
    let entries: string[] = []
    try {
      entries = fs.readdirSync(root)
    } catch {
      return { removed }
    }
    const cutoff = Date.now() - 30 * 24 * 3600 * 1000
    for (const key of entries) {
      if (referenced.has(key)) continue
      const dir = path.join(root, key)
      const stat = statSafe(dir)
      if (!stat || stat.mtimeMs > cutoff) continue
      try {
        fs.rmSync(dir, { recursive: true, force: true })
        removed++
      } catch {
        /* ignore */
      }
    }
    if (removed) this.deps.logger.info('media', `cache cleanup removed ${removed} unused assets`)
    return { removed }
  }

  readAssetInfo(key: string): MediaAsset | null {
    try {
      return readJson<MediaAsset>(this.infoPath(key))
    } catch {
      return null
    }
  }
}

function readDuration(probe: ProbeResult, video: ProbeStream): number {
  const fromFormat = Number(probe.format.duration)
  if (Number.isFinite(fromFormat) && fromFormat > 0) return fromFormat
  const fromStream = Number(video.duration)
  if (Number.isFinite(fromStream) && fromStream > 0) return fromStream
  const tag = probe.format.tags?.DURATION ?? video.tags?.DURATION
  if (tag) {
    const m = /^(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(tag)
    if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
  }
  return 0
}

function displaySize(video: ProbeStream): { width: number; height: number } {
  let width = video.width ?? 0
  let height = video.height ?? 0
  const rotation =
    video.side_data_list?.find((d) => typeof d.rotation === 'number')?.rotation ??
    Number(video.tags?.rotate ?? 0)
  if (Math.abs(rotation) % 180 === 90) {
    const tmp = width
    width = height
    height = tmp
  }
  const sar = video.sample_aspect_ratio
  if (sar && sar !== '0:1' && sar !== '1:1') {
    const [num, den] = sar.split(':').map(Number)
    if (num > 0 && den > 0) width = Math.round(width * (num / den))
  }
  return { width, height }
}

function readFps(video: ProbeStream): { fps: number | null; isVfr: boolean } {
  const parse = (value?: string): number | null => {
    if (!value) return null
    const [a, b] = value.split('/').map(Number)
    if (!b) return null
    const fps = a / b
    return Number.isFinite(fps) && fps > 0 ? fps : null
  }
  const avg = parse(video.avg_frame_rate)
  const real = parse(video.r_frame_rate)
  const fps = avg ?? real
  const isVfr = avg !== null && real !== null && Math.abs(avg - real) / real > 0.01
  return { fps, isVfr }
}
