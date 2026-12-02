import fs from 'node:fs'
import path from 'node:path'
import type { VideoInstance } from '@shared/schema'
import type { ResolvedVideo } from '@shared/resolve'
import { resolveVideo } from '@shared/resolve'
import { buildForegroundSpec, buildBackgroundSpec, elementTexts, setMeasuringContext } from '@shared/overlaySpec'
import type { OverlaySpec } from '@shared/overlaySpec'
import { rasterizeWithAlphaFallback } from './rasterizer'
import { FfmpegRunner, FfmpegError, getCapabilities, probeFile, type FfmpegPaths } from './ffmpeg'
import { buildFinalArgs, buildSegmentArgs } from '../render/buildArgs'
import { buildRenderPlan, segmentInput } from '../render/plan'
import { sanitizeFileName, uniqueFileName } from '../render/fileNaming'

export type RenderStage = 'validating' | 'preparing' | 'rendering' | 'finalizing' | 'done'

export interface RenderProgress {
  /** 0..1 — monotonic across every stage */
  percent: number
  stage: RenderStage
  item: number
  itemCount: number
  message: string
  elapsedMs: number
  etaSec: number | null
}

export interface RenderRequest {
  instance: VideoInstance
  /** absolute path + facts per assetKey (see MediaService) */
  media: Record<string, { durationSec: number; path: string; hasAudio?: boolean }>
  /** directory that holds the instance's `assets/` folder (design snapshot) */
  designDir: string
  /** absolute path of the music file when mode === 'custom' */
  outputDir: string
  fileName: string
  tempRoot: string
  ffmpeg: FfmpegPaths
  /**
   * Overlay producer. In the app this is the Chromium capture (§15.2); tests and
   * headless runs use the Skia rasterizer. Both consume the same `OverlaySpec`.
   */
  renderOverlay?: (spec: OverlaySpec) => Promise<{ png: Buffer; via: string }>
  onProgress?: (p: RenderProgress) => void
  signal?: AbortSignal
  logPath?: string | null
}

export interface RenderResult {
  outputPath: string
  durationSec: number
  elapsedMs: number
}

/** Stage weights — every stage contributes real work, the sum is 1. */
const WEIGHTS: Record<Exclude<RenderStage, 'done'>, number> = {
  validating: 0.02,
  preparing: 0.1,
  rendering: 0.83,
  finalizing: 0.05
}

export class RenderService {
  private active: { jobId: string; runner: FfmpegRunner } | null = null

  get busy(): boolean {
    return this.active !== null
  }

  get currentJobId(): string | null {
    return this.active?.jobId ?? null
  }

  cancel(): boolean {
    if (!this.active) return false
    this.active.runner.cancel()
    return true
  }

  /**
   * §15.1 pipeline: validate → freeze plan → prepare PNGs → per-slot segments →
   * assemble + music mix + encode → `.partial` → atomic rename → cleanup.
   */
  async render(req: RenderRequest): Promise<RenderResult> {
    if (this.active) {
      throw new FfmpegError('E_RENDER_BUSY', 'An export is already running. Wait for it to finish.')
    }
    const jobId = `render-${Date.now()}`
    const started = Date.now()
    // jobDir already is temp/render-<jobId> (see Workspace.startRender)
    const tempDir = req.tempRoot
    const runner = new FfmpegRunner()
    this.active = { jobId, runner }

    const logLines: string[] = []
    const log = (line: string): void => {
      logLines.push(line)
      if (logLines.length > 500) logLines.shift()
    }

    const resolved = resolveVideo(req.instance, req.media)
    if (!resolved.slots.length) {
      this.active = null
      throw new FfmpegError('E_EMPTY_VIDEO', 'This video has no slots.')
    }

    let lastPercent = 0
    const emit = (
      stage: RenderStage,
      fraction: number,
      item: number,
      itemCount: number,
      message: string
    ): void => {
      const base = stageBase(stage)
      const total = base + WEIGHTS[stage as Exclude<RenderStage, 'done'>] * clamp01(fraction)
      const percent = Math.max(lastPercent, clamp01(total))
      lastPercent = percent
      const elapsedMs = Date.now() - started
      const etaSec =
        percent > 0.1 && percent < 1 ? Math.round(((elapsedMs / percent) * (1 - percent)) / 1000) : null
      req.onProgress?.({ percent, stage, item, itemCount, message, elapsedMs, etaSec })
    }

    const cleanup = (): void => {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true })
      } catch (err) {
        log(`cleanup failed: ${String(err)}`)
      }
    }

    const caps = getCapabilities(req.ffmpeg.ffmpeg)
    const buildEnv = { modernFpsMode: caps.modernFpsMode, modernAmix: caps.modernAmix }
    const outputName = sanitizeFileName(req.fileName, req.instance.name || 'video')
    const outputFile = uniqueFileName(req.outputDir, outputName, '.mp4')
    const outputPath = path.join(req.outputDir, outputFile)
    const partialPath = `${outputPath}.partial`

    try {
      emit('validating', 0, 0, resolved.slots.length, 'Validating video')
      fs.mkdirSync(tempDir, { recursive: true })
      fs.mkdirSync(req.outputDir, { recursive: true })
      log(`job ${jobId} started: ${resolved.slots.length} slots, ${resolved.totalDuration.toFixed(2)}s`)

      emit('preparing', 0, 0, resolved.slots.length, 'Rendering backgrounds and text overlays')
      const assets = assetMap(resolved.design, req.designDir)
      // measuring context for layout (Skia metrics == Chromium metrics for the same files)
      const { createCanvas } = await import('@napi-rs/canvas')
      const measureCanvas = createCanvas(1, 1)
      const measureCtx = measureCanvas.getContext('2d')
      setMeasuringContext({
        measureText: (text: string) => measureCtx.measureText(text),
        set font(value: string) {
          measureCtx.font = value
        },
        get font() {
          return measureCtx.font
        }
      })

      const overlay = req.renderOverlay ?? ((spec: OverlaySpec) => rasterizeWithAlphaFallback(spec).then((png) => ({ png, via: 'skia' })))
      const backgroundPng = path.join(tempDir, 'bg.png')
      const bgSpec = buildBackgroundSpec(resolved.design, assets)
      fs.writeFileSync(backgroundPng, (await overlay(bgSpec)).png)

      const foregrounds: string[] = []
      for (const slot of resolved.slots) {
        if (req.signal?.aborted) throw new FfmpegError('E_CANCELLED', 'Export cancelled.')
        const texts = elementTexts(
          resolved.mainTitle,
          slot.rankText,
          slot.slot.title,
          slot.slot.subtitle
        )
        const spec = buildForegroundSpec(resolved.design, texts, assets)
        const file = path.join(tempDir, `fg_${String(slot.index).padStart(2, '0')}.png`)
        const rendered = await overlay(spec)
        if (slot.index === 0) log(`overlay renderer: ${rendered.via}`)
        fs.writeFileSync(file, rendered.png)
        foregrounds.push(file)
        emit(
          'preparing',
          (slot.index + 1) / resolved.slots.length,
          slot.index + 1,
          resolved.slots.length,
          `Rendering overlays (${slot.index + 1}/${resolved.slots.length})`
        )
      }

      emit('rendering', 0, 0, resolved.slots.length, 'Rendering items')
      const hasAudio: Record<string, boolean> = {}
      for (const [key, info] of Object.entries(req.media)) hasAudio[key] = info.hasAudio !== false
      const plan = buildRenderPlan(resolved, {
        tempDir,
        musicPath: null,
        designDir: req.designDir,
        hasAudio
      })
      const totalWeight = plan.slots.reduce((acc, s) => acc + s.duration, 0) || 1
      let completedWeight = 0

      for (const segment of plan.slots) {
        if (req.signal?.aborted) throw new FfmpegError('E_CANCELLED', 'Export cancelled.')
        emit(
          'rendering',
          completedWeight / totalWeight,
          segment.index + 1,
          plan.slots.length,
          `Rendering item ${segment.index + 1}/${plan.slots.length}`
        )
        const input = segmentInput(plan, segment, resolved, {
          background: backgroundPng,
          foreground: foregrounds[segment.index]
        })
        const args = buildSegmentArgs(input, resolved.render, buildEnv)
        log(`segment ${segment.index} args: ${args.join(' ')}`)
        await runner.run(req.ffmpeg.ffmpeg, args, {
          signal: req.signal,
          onStderr: (line) => log(line),
          onProgress: (_line, snap) => {
            const t = snap.outTimeUs !== null ? snap.outTimeUs / 1_000_000 : 0
            const frac = (completedWeight + Math.min(t, segment.duration)) / totalWeight
            emit(
              'rendering',
              frac,
              segment.index + 1,
              plan.slots.length,
              `Rendering item ${segment.index + 1}/${plan.slots.length}`
            )
          }
        })
        completedWeight += segment.duration
      }

      emit('finalizing', 0, plan.slots.length, plan.slots.length, 'Assembling and encoding')
      const listFile = path.join(tempDir, 'list.txt')
      fs.writeFileSync(
        listFile,
        plan.slots.map((s) => `file '${s.output.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n') + '\n'
      )
      const finalArgs = buildFinalArgs(
        {
          listFile,
          outputPartial: partialPath,
          totalDuration: plan.totalDuration,
          fps: plan.fps,
          music: plan.music,
          render: resolved.render
        },
        buildEnv
      )
      log(`final args: ${finalArgs.join(' ')}`)
      await runner.run(req.ffmpeg.ffmpeg, finalArgs, {
        signal: req.signal,
        onStderr: (line) => log(line),
        onProgress: (_line, snap) => {
          const t = snap.outTimeUs !== null ? snap.outTimeUs / 1_000_000 : 0
          emit('finalizing', t / Math.max(0.001, plan.totalDuration), plan.slots.length, plan.slots.length, 'Assembling and encoding')
        }
      })

      if (!fs.existsSync(partialPath) || fs.statSync(partialPath).size === 0) {
        throw new FfmpegError('E_OUTPUT_EMPTY', 'The export produced an empty file.')
      }
      // §15.5 — past this point cancellation no longer applies
      fs.renameSync(partialPath, outputPath)
      const info = probeFile(req.ffmpeg.ffprobe, outputPath)
      const durationSec = Number(info.format.duration ?? plan.totalDuration)
      lastPercent = 1
      req.onProgress?.({
        percent: 1,
        stage: 'done',
        item: plan.slots.length,
        itemCount: plan.slots.length,
        message: 'Export finished',
        elapsedMs: Date.now() - started,
        etaSec: 0
      })
      log(`job ${jobId} finished in ${Date.now() - started}ms → ${outputPath}`)
      return { outputPath, durationSec, elapsedMs: Date.now() - started }
    } catch (err) {
      try {
        if (fs.existsSync(partialPath)) fs.rmSync(partialPath, { force: true })
      } catch {
        /* ignore */
      }
      throw err
    } finally {
      cleanup()
      this.active = null
      if (req.logPath) {
        try {
          fs.mkdirSync(path.dirname(req.logPath), { recursive: true })
          fs.writeFileSync(req.logPath, logLines.join('\n') + '\n')
        } catch {
          /* logging must never break a render */
        }
      }
    }
  }
}

/**
 * design asset id (relative path stored in the JSON) → absolute path on disk.
 * Resolved against the instance/template asset directory only, so a tampered
 * design can never point FFmpeg or the rasterizer outside of it.
 */
function assetMap(design: ResolvedVideo['design'], designDir: string): Record<string, string> {
  const root = path.resolve(designDir)
  const keys = new Set<string>()
  if (design.background.image) keys.add(design.background.image)
  if (design.audio.music.file) keys.add(design.audio.music.file)
  for (const d of design.decorations) keys.add(d.file)
  const out: Record<string, string> = {}
  for (const key of keys) {
    const abs = path.resolve(root, key)
    if (abs === root || !abs.startsWith(root + path.sep)) continue
    out[key] = abs
  }
  return out
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

function stageBase(stage: RenderStage): number {
  switch (stage) {
    case 'validating':
      return 0
    case 'preparing':
      return WEIGHTS.validating
    case 'rendering':
      return WEIGHTS.validating + WEIGHTS.preparing
    case 'finalizing':
      return WEIGHTS.validating + WEIGHTS.preparing + WEIGHTS.rendering
    case 'done':
      return 1
  }
}

export { FfmpegError }
export type { OverlaySpec }
