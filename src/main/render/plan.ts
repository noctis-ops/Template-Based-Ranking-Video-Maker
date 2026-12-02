import type { ResolvedVideo } from '@shared/resolve'
import type { SegmentInput } from './buildArgs'

export interface RenderSegment {
  index: number
  duration: number
  clip: { path: string; kind: 'video' | 'image'; trimStart: number; hasAudio: boolean } | null
  muted: boolean
  volume: number
  fadeIn: number
  fadeOut: number
  output: string
}

export interface RenderPlan {
  totalDuration: number
  fps: number
  canvas: { width: number; height: number }
  slots: RenderSegment[]
  music: { path: string; loop: boolean; volume: number; fadeOutSec: number } | null
}

function absAsset(designDir: string, rel: string | null): string | null {
  if (!rel) return null
  return `${designDir}/${rel}`.replace(/\\/g, '/')
}

/**
 * §15.1 — freeze the export plan from `ResolvedVideo` at the moment Export is
 * pressed. Later edits can never affect a running job.
 */
export interface BuildPlanOptions {
  tempDir: string
  musicPath: string | null
  designDir: string
  /** assetKey → does the source file carry an audio stream? */
  hasAudio?: Record<string, boolean>
}

export function buildRenderPlan(resolved: ResolvedVideo, opts: BuildPlanOptions): RenderPlan {
  const segments: RenderSegment[] = resolved.slots.map((slot, index) => {
    const next = resolved.slots[index + 1]
    // A `fade` boundary darkens the outgoing tail of slot i and the incoming head of i+1.
    const fadeOut = next && next.transitionIn.type === 'fade' ? next.transitionIn.duration : 0
    const fadeIn = slot.transitionIn.type === 'fade' && index > 0 ? slot.transitionIn.duration : 0
    return {
      index,
      duration: slot.effectiveDuration,
      clip: slot.mediaPath
        ? {
            path: slot.mediaPath,
            kind: slot.mediaKind ?? 'video',
            trimStart: slot.slot.trimStart,
            hasAudio: slot.slot.media ? (opts.hasAudio?.[slot.slot.media.assetKey] ?? true) : false
          }
        : null,
      muted: slot.muted,
      volume: slot.volume,
      fadeIn,
      fadeOut,
      output: `${opts.tempDir}/seg_${String(index + 1).padStart(2, '0')}.mkv`
    }
  })

  // template music lives inside the design assets, custom music is an absolute user path
  const musicRel = resolved.music.mode === 'template' ? resolved.music.file : null
  const musicFromAssets = absAsset(opts.designDir, musicRel)
  const musicPath = resolved.music.mode === 'custom' ? (opts.musicPath ?? resolved.music.file) : musicFromAssets
  const music =
    resolved.music.mode !== 'none' && musicPath
      ? {
          path: musicPath,
          loop: resolved.music.loop,
          volume: resolved.music.volume,
          fadeOutSec: resolved.music.fadeOutSec
        }
      : null

  return {
    totalDuration: resolved.totalDuration,
    fps: resolved.canvas.fps,
    canvas: { width: resolved.canvas.width, height: resolved.canvas.height },
    slots: segments,
    music
  }
}

/** Convert a plan segment into the ffmpeg builder input (pure). */
export function segmentInput(
  plan: RenderPlan,
  segment: RenderSegment,
  resolved: ResolvedVideo,
  pngs: { background: string; foreground: string }
): SegmentInput {
  const slot = resolved.slots[segment.index]
  return {
    backgroundPng: pngs.background,
    foregroundPng: pngs.foreground,
    clip: segment.clip,
    duration: segment.duration,
    fps: plan.fps,
    canvas: plan.canvas,
    videoBox: resolved.design.videoBox.rect,
    fit: slot.fit,
    crop: slot.crop,
    muted: segment.muted,
    volume: segment.volume,
    fadeIn: segment.fadeIn,
    fadeOut: segment.fadeOut,
    output: segment.output
  }
}
