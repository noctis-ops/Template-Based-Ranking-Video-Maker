import type { Template, Slot, VideoInstance } from './schema'

export const MIN_SLOT_DURATION = 0.1
export const TRANSITION_MAX_FRACTION = 0.4

export function snapToFrame(seconds: number, fps: number): number {
  return Math.round(seconds * fps) / fps
}

/** §10.3 — available media duration (∞ for images / unknown) */
export function availableDuration(
  slot: Slot,
  mediaDurationSec: number | null | undefined,
  kind: 'video' | 'image' | null
): number {
  if (kind === 'image') return Number.POSITIVE_INFINITY
  if (mediaDurationSec === null || mediaDurationSec === undefined) return Number.POSITIVE_INFINITY
  return Math.max(0, mediaDurationSec - (slot.trimStart ?? 0))
}

/**
 * §10.3 — `effectiveDuration = snapToFrame(min(requested, available))`.
 * Images and unknown media fall back to `requested`. Never below MIN_SLOT_DURATION.
 */
export function effectiveDuration(
  slot: Slot,
  defaultDuration: number,
  fps: number,
  mediaDurationSec?: number | null,
  kind?: 'video' | 'image' | null
): number {
  const requested = slot.duration ?? defaultDuration
  const available = availableDuration(slot, mediaDurationSec, kind ?? slot.media?.kind ?? null)
  const raw = Math.min(requested, available)
  const snapped = snapToFrame(raw, fps)
  return Math.max(MIN_SLOT_DURATION, snapped)
}

export function slotStarts(durations: number[]): number[] {
  const starts: number[] = []
  let acc = 0
  for (const d of durations) {
    starts.push(Number(acc.toFixed(6)))
    acc += d
  }
  return starts
}

export function totalDuration(durations: number[]): number {
  return Number(durations.reduce((a, b) => a + b, 0).toFixed(6))
}

export type TransitionType = 'cut' | 'fade'
export interface ResolvedTransition {
  type: TransitionType
  duration: number
}

interface TransitionSources {
  instance: VideoInstance
  design: Template
  slot: Slot
  /** effective durations of the neighbouring slots (prev, current) */
  prevDuration?: number
  duration?: number
}

/**
 * §15.4 — the transition belongs to the boundary entering `slot`.
 * Priority: slot.transitionIn (≠ inherit) → instance override → design default.
 * Fade duration is clamped to 40% of the shorter adjacent slot. `cut` carries no duration.
 */
export function resolveTransition({
  instance,
  design,
  slot,
  prevDuration,
  duration
}: TransitionSources): ResolvedTransition {
  const type: TransitionType =
    slot.transitionIn !== 'inherit'
      ? slot.transitionIn
      : (instance.overrides.transition.type ?? design.transition.type)
  if (type === 'cut') return { type, duration: 0 }
  const base = instance.overrides.transition.duration ?? design.transition.duration
  const neighbours = [prevDuration, duration].filter(
    (d): d is number => typeof d === 'number' && Number.isFinite(d)
  )
  const limit = neighbours.length ? Math.min(...neighbours) * TRANSITION_MAX_FRACTION : base
  const clamped = Math.max(0, Math.min(base, limit))
  return { type: clamped > 0.001 ? 'fade' : 'cut', duration: clamped > 0.001 ? clamped : 0 }
}
