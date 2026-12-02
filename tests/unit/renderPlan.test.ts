import { describe, it, expect } from 'vitest'
import { buildRenderPlan } from '@main/render/plan'
import { buildSegmentArgs, buildFinalArgs, buildSegmentFilter } from '@main/render/buildArgs'
import { createDefaultTemplate } from '@shared/defaults'
import { resolveVideo } from '@shared/resolve'
import type { Template, VideoInstance } from '@shared/schema'

const design = (patch: (t: Template) => void = () => undefined): Template => {
  const t = createDefaultTemplate({ id: 'tpl_plan', name: 'Plan' })
  patch(t)
  return t
}

const instance = (count: number, patch?: (i: VideoInstance) => void): VideoInstance => {
  const d = design()
  const inst: VideoInstance = {
    schemaVersion: 1,
    id: 'vid_plan',
    name: 'Plan video',
    createdAt: '',
    updatedAt: '',
    source: { templateId: d.id, templateName: d.name, templateUpdatedAt: d.updatedAt },
    design: d,
    mainTitle: 'Top 10',
    overrides: { ranking: {}, transition: {}, music: { mode: 'template' }, originalAudio: {} },
    slots: Array.from({ length: count }, (_, i) => ({
      id: `slot_${i}`,
      title: `Item ${i}`,
      subtitle: '',
      rankLabel: null,
      media: { path: `C:/clips/${i}.mp4`, kind: 'video' as const, assetKey: `k${i}` },
      trimStart: 0,
      duration: null,
      fit: null,
      crop: { x: 0.5, y: 0.5 },
      audio: { muted: null, volume: null },
      transitionIn: 'inherit' as const
    })),
    export: { fileName: null }
  }
  patch?.(inst)
  return inst
}

const media = (count: number, duration = 4): Record<string, { durationSec: number; path: string; hasAudio: boolean }> =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [
      `k${i}`,
      { durationSec: duration, path: `C:/clips/${i}.mp4`, hasAudio: true }
    ])
  )

describe('render plan (§15)', () => {
  it('one segment per slot with contiguous output paths and durations', () => {
    const inst = instance(3)
    inst.design.slots.defaultDuration = 2
    const resolved = resolveVideo(inst, media(3))
    const plan = buildRenderPlan(resolved, { tempDir: '/tmp/job', musicPath: null, designDir: '/tpl' })
    expect(plan.slots).toHaveLength(3)
    expect(plan.totalDuration).toBeCloseTo(6, 6)
    expect(plan.slots.map((s) => s.duration)).toEqual([2, 2, 2])
    expect(plan.slots[0].output).toBe('/tmp/job/seg_01.mkv')
    expect(plan.slots[2].output).toBe('/tmp/job/seg_03.mkv')
  })

  it('first slot never fades in, last slot never fades out', () => {
    const inst = instance(3)
    inst.design.slots.defaultDuration = 4
    inst.design.transition = { type: 'fade', duration: 0.5 }
    const resolved = resolveVideo(inst, media(3))
    const plan = buildRenderPlan(resolved, { tempDir: '/tmp/job', musicPath: null, designDir: '/tpl' })
    expect(plan.slots[0].fadeIn).toBe(0)
    expect(plan.slots[0].fadeOut).toBeCloseTo(0.5, 6)
    expect(plan.slots[1].fadeIn).toBeCloseTo(0.5, 6)
    expect(plan.slots[1].fadeOut).toBeCloseTo(0.5, 6)
    expect(plan.slots[2].fadeOut).toBe(0)
  })

  it('cut transitions remove every fade', () => {
    const inst = instance(3)
    inst.design.slots.defaultDuration = 4
    inst.design.transition = { type: 'cut', duration: 0.5 }
    const resolved = resolveVideo(inst, media(3))
    const plan = buildRenderPlan(resolved, { tempDir: '/tmp/job', musicPath: null, designDir: '/tpl' })
    expect(plan.slots.every((s) => s.fadeIn === 0 && s.fadeOut === 0)).toBe(true)
  })

  it('empty slots become transparent placeholder segments', () => {
    const inst = instance(2)
    inst.design.slots.defaultDuration = 2
    inst.slots[1].media = null
    const resolved = resolveVideo(inst, media(2))
    const plan = buildRenderPlan(resolved, { tempDir: '/tmp/job', musicPath: null, designDir: '/tpl' })
    expect(plan.slots[1].clip).toBeNull()
  })

  it('music is resolved only for a custom mode with an existing file', () => {
    const inst = instance(1)
    inst.overrides.music = { mode: 'custom', file: 'C:/music/a.mp3', volume: 0.4, loop: true }
    inst.design.slots.defaultDuration = 2
    const resolved = resolveVideo(inst, media(1))
    const plan = buildRenderPlan(resolved, { tempDir: '/tmp/job', musicPath: 'C:/music/a.mp3', designDir: '/tpl' })
    expect(plan.music).toMatchObject({ path: 'C:/music/a.mp3', loop: true })
    expect(plan.music?.volume).toBeCloseTo(0.4, 6)

    // a custom mode without any file never produces a music track
    inst.overrides.music = { mode: 'custom', file: undefined, volume: 0.4, loop: true }
    const resolved2 = resolveVideo(inst, media(1))
    expect(buildRenderPlan(resolved2, { tempDir: '/tmp/job', musicPath: null, designDir: '/tpl' }).music).toBeNull()
    // mode 'none' wins over everything
    inst.overrides.music = { mode: 'none' }
    expect(
      buildRenderPlan(resolveVideo(inst, media(1)), {
        tempDir: '/tmp/job',
        musicPath: 'C:/music/a.mp3',
        designDir: '/tpl'
      }).music
    ).toBeNull()
  })
})

describe('ffmpeg argv construction (§15.3)', () => {
  const render: Template['render'] = createDefaultTemplate({ id: 'x', name: 'y' }).render

  const segment = {
    index: 0,
    duration: 2,
    fps: 30,
    canvas: { width: 1080, height: 1920 },
    videoBox: { x: 40, y: 590, width: 1000, height: 860 },
    fit: 'fill' as const,
    crop: { x: 0.5, y: 0.5 },
    backgroundPng: '/tmp/bg.png',
    foregroundPng: '/tmp/fg.png',
    output: '/tmp/seg.mkv',
    clip: { path: 'C:/clips/a b.mp4', kind: 'video' as const, trimStart: 1.25, hasAudio: true },
    muted: false,
    volume: 1,
    fadeIn: 0.25,
    fadeOut: 0.25
  }

  it('passes every user path as a separate argv element (no shell quoting)', () => {
    const args = buildSegmentArgs(segment, render)
    expect(args).toContain('C:/clips/a b.mp4')
    expect(args).toContain('/tmp/bg.png')
    expect(args.join(' ')).not.toContain("'C:/clips")
  })

  it('keeps the filter graph free of user text and paths', () => {
    const graph = buildSegmentFilter(segment)
    expect(graph).not.toContain('C:/clips')
    expect(graph).not.toContain('/tmp')
    expect(graph).toContain('[0:v]')
    expect(graph).toContain('overlay=')
    // one video + one audio output label
    expect(graph).toContain('[v]')
    expect(graph).toContain('[a]')
    expect(graph.split('\n').join('')).toMatch(/\[v\]$|\[v\];/)
  })

  it('uses -ss/-t as input options for accurate trimming', () => {
    const args = buildSegmentArgs(segment, render)
    const ss = args.indexOf('-ss')
    const input = args.indexOf('-i', ss)
    expect(ss).toBeGreaterThan(-1)
    expect(input).toBeGreaterThan(ss)
    expect(args[ss + 1]).toBe('1.25')
  })

  it('adapts the fps flag to the FFmpeg build', () => {
    expect(buildSegmentArgs(segment, render, { modernFpsMode: true, modernAmix: true })).toContain('-fps_mode')
    const legacy = buildSegmentArgs(segment, render, { modernFpsMode: false, modernAmix: false })
    expect(legacy).toContain('-vsync')
    expect(legacy.join(' ')).not.toContain('-fps_mode')
  })

  it('silence is generated for muted / audio-less clips', () => {
    const silent = { ...segment, clip: { ...segment.clip, hasAudio: false } }
    const graph = buildSegmentFilter(silent)
    expect(graph).toContain('anullsrc')
    expect(graph).not.toContain('[1:a]aresample')
  })

  it('final assemble always produces H.264 + AAC MP4 with faststart', () => {
    const args = buildFinalArgs({
      listFile: '/tmp/list.txt',
      outputPartial: '/tmp/out.mp4.partial',
      totalDuration: 10,
      fps: 30,
      music: null,
      render
    })
    expect(args).toContain('-c:v')
    expect(args[args.indexOf('-c:v') + 1]).toBe('copy')
    expect(args[args.indexOf('-c:a') + 1]).toBe('aac')
    expect(args).toContain('+faststart')
    expect(args).toContain('/tmp/out.mp4.partial')
    expect(args).toContain('-t')
    // the video track is quantised to the frame grid so timestamps stay exact
    expect(args[args.indexOf('-video_track_timescale') + 1]).toBe('30')
  })

  it('music mixing is gated on the FFmpeg capability probe', () => {
    const input = {
      listFile: '/tmp/list.txt',
      outputPartial: '/tmp/o.mp4',
      totalDuration: 5,
      fps: 30,
      music: { path: 'C:/m/a.mp3', loop: true, volume: 0.3, fadeOutSec: 1 },
      render
    }
    const modern = buildFinalArgs(input, { modernFpsMode: true, modernAmix: true }).join(' ')
    expect(modern).toContain('amix=inputs=2:duration=first:normalize=0')
    const legacy = buildFinalArgs(input, { modernFpsMode: false, modernAmix: false }).join(' ')
    expect(legacy).toContain('amix=inputs=2:duration=first:dropout_transition=0')
    expect(legacy).not.toContain('normalize=0')
  })
})
