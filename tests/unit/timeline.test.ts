import { describe, it, expect } from 'vitest'
import { snapToFrame, effectiveDuration, slotStarts, totalDuration, resolveTransition, MIN_SLOT_DURATION } from '@shared/timeline'
import type { Slot, Template, VideoInstance } from '@shared/schema'

const slot = (patch: Partial<Slot> = {}): Slot =>
  ({
    id: 's1',
    title: '',
    subtitle: '',
    rankLabel: null,
    media: null,
    trimStart: 0,
    duration: null,
    fit: null,
    crop: { x: 0.5, y: 0.5 },
    audio: { muted: null, volume: null },
    transitionIn: 'inherit',
    ...patch
  }) as Slot

describe('timeline & slot duration (§12)', () => {
  it('snaps to the nearest frame boundary', () => {
    expect(snapToFrame(1.51, 30)).toBeCloseTo(45 / 30, 6)
    expect(snapToFrame(1.52, 30)).toBeCloseTo(46 / 30, 6)
    expect(snapToFrame(2, 30)).toBe(2)
    expect(snapToFrame(1 / 120, 30)).toBe(0)
  })

  it('a requested duration longer than the clip is shortened to what is available', () => {
    const d = effectiveDuration(slot({ duration: 5 }), 3, 30, 3.2, 'video')
    expect(d).toBeCloseTo(snapToFrame(3.2, 30), 6)
    expect(d).toBeLessThanOrEqual(3.2)
  })

  it('a requested duration shorter than the clip is kept, trimmed clips count from trimStart', () => {
    expect(effectiveDuration(slot({ duration: 2 }), 3, 30, 9.9, 'video')).toBe(2)
    expect(effectiveDuration(slot({ duration: 9 }), 3, 30, 5, 'video')).toBe(5)
    expect(effectiveDuration(slot({ duration: 9, trimStart: 4 }), 3, 30, 5, 'video')).toBe(1)
  })

  it('auto duration uses the template default; images are never shortened', () => {
    expect(effectiveDuration(slot({ duration: null }), 4, 30, 1, 'video')).toBe(1)
    expect(effectiveDuration(slot({ duration: null }), 4, 30, 9, 'video')).toBe(4)
    expect(effectiveDuration(slot({ duration: 4 }), 3, 30, 0, 'image')).toBe(4)
  })

  it('unknown media duration keeps the requested value', () => {
    expect(effectiveDuration(slot({ duration: 2.5 }), 3, 30, undefined, 'video')).toBe(2.5)
    expect(effectiveDuration(slot({ duration: 2.5 }), 3, 30, null, 'video')).toBe(2.5)
  })

  it('never drops below the minimum', () => {
    expect(effectiveDuration(slot({ duration: 5 }), 3, 30, 0, 'video')).toBe(MIN_SLOT_DURATION)
    expect(MIN_SLOT_DURATION).toBeGreaterThan(0)
  })

  it('every slot is a whole number of frames (no audio drift)', () => {
    const fps = 30
    for (const [requested, available] of [
      [1.01, 10],
      [2.337, 10],
      [4.999, 4.2]
    ] as const) {
      const frames = effectiveDuration(slot({ duration: requested }), 3, fps, available, 'video') * fps
      expect(Math.abs(frames - Math.round(frames))).toBeLessThan(1e-6)
    }
  })

  it('slotStarts/totalDuration stay contiguous', () => {
    const durs = [2, 1.5, 3]
    expect(slotStarts(durs)).toEqual([0, 2, 3.5])
    expect(totalDuration(durs)).toBe(6.5)
  })

  it('transitions: priority slot → instance → design, cut carries no duration', () => {
    const design = { transition: { type: 'fade', duration: 0.5 } } as Template
    const make = (patch: Record<string, unknown>): VideoInstance =>
      ({ overrides: { transition: { type: undefined, duration: undefined } }, ...patch }) as unknown as VideoInstance

    const inherited = make({})
    expect(resolveTransition({ instance: inherited, design, slot: slot(), prevDuration: 4, duration: 4 })).toEqual({
      type: 'fade',
      duration: 0.5
    })
    const overridden = make({ overrides: { transition: { type: 'cut', duration: undefined } } })
    expect(resolveTransition({ instance: overridden, design, slot: slot(), prevDuration: 4, duration: 4 }).type).toBe('cut')
    const slotCut = make({})
    expect(
      resolveTransition({ instance: slotCut, design, slot: slot({ transitionIn: 'cut' }), prevDuration: 4, duration: 4 }).type
    ).toBe('cut')
  })

  it('fades are clamped to 40% of the shorter neighbour', () => {
    const design = { transition: { type: 'fade', duration: 1 } } as Template
    const instance = { overrides: { transition: { type: undefined, duration: undefined } } } as unknown as VideoInstance
    const t = resolveTransition({ instance, design, slot: slot(), prevDuration: 0.5, duration: 3 })
    expect(t.duration).toBeCloseTo(0.2, 6)
  })
})
