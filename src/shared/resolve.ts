import type { Template, VideoInstance, Slot, RankingConfig } from './schema'
import { effectiveDuration as computeEffectiveDuration, slotStarts, totalDuration } from './timeline'
import { rankText } from './ranking'
import { resolveTransition, type TransitionType } from './timeline'

export interface ResolvedSlot {
  slot: Slot
  index: number
  rankText: string
  mediaPath: string | null
  mediaKind: 'video' | 'image' | null
  mediaDurationSec: number | null
  effectiveDuration: number
  available: number
  requested: number
  shortened: boolean
  fit: 'fill' | 'fit'
  crop: { x: number; y: number }
  muted: boolean
  volume: number
  transitionIn: { type: TransitionType; duration: number }
  start: number
}

export interface ResolvedMusic {
  mode: 'template' | 'none' | 'custom'
  /** absolute path (custom) or instance-relative asset path (template) */
  file: string | null
  volume: number
  loop: boolean
  fadeOutSec: number
}

export interface ResolvedVideo {
  id: string
  name: string
  design: Template
  mainTitle: string
  canvas: Template['canvas']
  ranking: RankingConfig
  slots: ResolvedSlot[]
  totalDuration: number
  /** §15.4: the first slot never fades in, the last never fades out */
  firstSlotFadesOut: boolean
  lastSlotFadesIn: boolean
  keepOriginal: boolean
  originalVolume: number
  music: ResolvedMusic
  render: Template['render']
  exportFileName: string | null
}

export interface MediaLookup {
  /** duration in seconds for a media asset key */
  durationSec?: number | null
}

function resolveRanking(instance: VideoInstance): RankingConfig {
  const d = instance.design.ranking
  const o = instance.overrides.ranking
  return {
    direction: o.direction ?? d.direction,
    startNumber: o.startNumber !== undefined ? o.startNumber : d.startNumber,
    format: o.format ?? d.format,
    numerals: o.numerals ?? d.numerals
  }
}

function resolveMusic(instance: VideoInstance): ResolvedMusic {
  const templateMusic = instance.design.audio.music
  const override = instance.overrides.music
  if (override.mode === 'none') {
    return { mode: 'none', file: null, volume: 0, loop: false, fadeOutSec: 0 }
  }
  if (override.mode === 'custom') {
    return {
      mode: 'custom',
      file: override.file ?? null,
      volume: override.volume ?? templateMusic.volume,
      loop: override.loop ?? templateMusic.loop,
      fadeOutSec: templateMusic.fadeOutSec
    }
  }
  return {
    mode: 'template',
    file: templateMusic.file,
    volume: templateMusic.volume,
    loop: templateMusic.loop,
    fadeOutSec: templateMusic.fadeOutSec
  }
}

/**
 * §12 `resolveVideo` — pure merge of design + overrides + content.
 * The single source of truth for Preview, Rendering and Validation.
 */
export function resolveVideo(instance: VideoInstance, media: Record<string, MediaLookup> = {}): ResolvedVideo {
  const design = instance.design
  const ranking = resolveRanking(instance)
  const count = instance.slots.length
  const fps = design.canvas.fps

  const durations = instance.slots.map((slot) => {
    const asset = slot.media ? media[slot.media.assetKey] : undefined
    return computeEffectiveDuration(
      slot,
      design.slots.defaultDuration,
      fps,
      asset?.durationSec ?? null,
      slot.media?.kind ?? null
    )
  })

  const starts = slotStarts(durations)
  const keepOriginal = instance.overrides.originalAudio.keep ?? design.audio.keepOriginal
  const originalVolume = instance.overrides.originalAudio.volume ?? design.audio.originalVolume

  const slots: ResolvedSlot[] = instance.slots.map((slot, index) => {
    const asset = slot.media ? media[slot.media.assetKey] : undefined
    const requested = slot.duration ?? design.slots.defaultDuration
    const available =
      slot.media?.kind === 'image' || !slot.media
        ? Number.POSITIVE_INFINITY
        : asset?.durationSec != null
          ? Math.max(0, asset.durationSec - slot.trimStart)
          : Number.POSITIVE_INFINITY
    const muted = slot.audio.muted ?? !keepOriginal
    const volume = slot.audio.volume ?? originalVolume
    return {
      slot,
      index,
      rankText: rankText(slot, index, count, ranking),
      mediaPath: slot.media?.path ?? null,
      mediaKind: slot.media?.kind ?? null,
      mediaDurationSec: asset?.durationSec ?? null,
      effectiveDuration: durations[index],
      available,
      requested,
      shortened: Number.isFinite(available) && available < requested - 1 / fps,
      fit: slot.fit ?? design.videoBox.fit,
      crop: slot.crop,
      muted,
      volume,
      transitionIn: resolveTransition({
        instance,
        design,
        slot,
        prevDuration: index > 0 ? durations[index - 1] : undefined,
        duration: durations[index]
      }),
      start: starts[index]
    }
  })

  return {
    id: instance.id,
    name: instance.name,
    design,
    mainTitle: instance.mainTitle,
    canvas: design.canvas,
    ranking,
    slots,
    totalDuration: totalDuration(durations),
    firstSlotFadesOut: slots.length > 1 && slots[1].transitionIn.type === 'fade',
    lastSlotFadesIn: slots.length > 1 && slots[slots.length - 1].transitionIn.type === 'fade',
    keepOriginal,
    originalVolume,
    music: resolveMusic(instance),
    render: design.render,
    exportFileName: instance.export.fileName
  }
}

/** Slot at a given timeline position (used by Preview + overlay rasterization). */
export function slotAtTime(resolved: ResolvedVideo, time: number): { index: number; local: number } {
  if (!resolved.slots.length) return { index: 0, local: 0 }
  const t = Math.min(Math.max(0, time), Math.max(0, resolved.totalDuration - 1e-4))
  let idx = resolved.slots.length - 1
  for (let i = 0; i < resolved.slots.length; i++) {
    const start = resolved.slots[i].start
    if (t < start + resolved.slots[i].effectiveDuration - 1e-6) {
      idx = i
      break
    }
  }
  const local = t - resolved.slots[idx].start
  return { index: idx, local }
}

/** Stage fade opacity for `fade` transitions at a given time (§14 / §15.4 simulation). */
export function stageFadeOpacity(resolved: ResolvedVideo, time: number): number {
  const { index, local } = slotAtTime(resolved, time)
  const current = resolved.slots[index]
  let opacity = 1
  const tin = current.transitionIn
  if (index > 0 && tin.type === 'fade' && tin.duration > 0 && local < tin.duration) {
    opacity = Math.min(opacity, local / tin.duration)
  }
  const next = resolved.slots[index + 1]
  if (next && next.transitionIn.type === 'fade' && next.transitionIn.duration > 0) {
    const remaining = current.effectiveDuration - local
    if (remaining < next.transitionIn.duration) {
      opacity = Math.min(opacity, Math.max(0, remaining / next.transitionIn.duration))
    }
  }
  return Math.max(0, Math.min(1, opacity))
}
