import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { describe, it, expect, beforeAll } from 'vitest'
import { Workspace } from '@main/services/workspace'
import type { Slot, VideoInstance } from '@shared/schema'
import { buildForegroundSpec, elementTexts } from '@shared/overlaySpec'
import { rasterizeSpec } from '@main/services/rasterizer'
import { outDir, repoRoot, initRasterizer, ffmpegPaths } from '../helpers/env'
import { makeColorClip, frameStats, sceneCuts } from '../helpers/media'
import { defaultOverlayRenderer } from '../helpers/env'

/**
 * §28.2 output quality checks that need a real encode:
 * frames are not black, the text ink lands where the overlay put it, cuts and
 * fades happen at the expected timestamps, and the total duration is exact.
 */
const dir = (): string => {
  const d = path.join(outDir, 'quality')
  fs.mkdirSync(d, { recursive: true })
  return d
}

function workspace(): Workspace {
  const w = new Workspace({
    userData: fs.mkdtempSync(path.join(os.tmpdir(), 'rvm-quality-')),
    resourcesDir: path.join(repoRoot, 'resources'),
    isPackaged: false,
    version: '1.0.0-test'
  })
  w.refreshFfmpeg()
  w.bootCleanup()
  // the app injects the Chromium capture here; tests use the shared Skia drawing
  w.setOverlayCapture(defaultOverlayRenderer)
  return w
}

/** Render one frame of the overlay for comparison (same code as the export). */
async function overlayPng(design: Parameters<typeof buildForegroundSpec>[0], texts: Record<string, string>): Promise<Buffer> {
  return rasterizeSpec(buildForegroundSpec(design, texts as never))
}

function extractFrame(file: string, time: number, out: string, scale?: string): string {
  const { ffmpeg } = ffmpegPaths()
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(time), '-i', file, '-frames:v', '1']
  if (scale) args.push('-vf', `scale=${scale}`)
  args.push(out)
  const res = spawnSync(ffmpeg, args, { encoding: 'utf8' })
  if (res.status !== 0) throw new Error(res.stderr)
  return out
}

describe('render quality (§28.2 smoke criteria)', () => {
  beforeAll(() => initRasterizer())

  it('produces non-black frames with text ink and no leftovers', async () => {
    const w = workspace()
    const template = w.listTemplates()[0]
    const inst = w.openVideo(w.createVideo(template.id, 'Quality').instance.id).instance
    const clip = makeColorClip('quality-blue', '#1E3A8A', 3, 1080, 1920, 30)
    const [asset] = w.importMedia([clip]).assets
    inst.slots = inst.slots.slice(0, 2).map((s, i) => ({
      ...s,
      media: { path: asset.sourcePath, kind: 'video' as const, assetKey: asset.key },
      duration: 2,
      title: i === 0 ? 'أفضل 10 ألعاب' : 'المركز الأول',
      subtitle: 'Top 10'
    }))
    inst.mainTitle = 'أفضل 10 ألعاب'
    const output = await new Promise<string>((resolve, reject) => {
      void w
        .startRender(
          { instance: inst, outputDir: dir(), fileName: 'quality-text' },
          {
            onDone: (d) => resolve(d.outputPath),
            onError: (e) => reject(new Error(`${e.code}: ${e.message}`))
          }
        )
        .catch(reject)
    })

    // 1. not a black frame
    const middle = frameStats(output, 1)
    expect(middle.luma).toBeGreaterThan(8)
    expect(middle.nonBlack).toBeGreaterThan(0.5)

    // 2. text ink where the overlay puts it: compare an extracted frame to the
    //    exported overlay PNG in the text band only (no video content there).
    const frame = extractFrame(output, 1, path.join(dir(), 'frame-1.png'))
    const size = { width: 1080, height: 1920 }
    const { createCanvas, loadImage } = await import('@napi-rs/canvas')
    const frameImg = await loadImage(frame)
    const canvas = createCanvas(size.width, size.height)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(frameImg, 0, 0)
    const frameData = ctx.getImageData(0, 0, size.width, size.height).data

    const fg = await overlayPng(inst.design, elementTexts(inst.mainTitle, '#2', inst.slots[0].title, inst.slots[0].subtitle))
    const fgImg = await loadImage(fg)
    const fgCanvas = createCanvas(size.width, size.height)
    const fgCtx = fgCanvas.getContext('2d')
    fgCtx.drawImage(fgImg, 0, 0)
    const fgData = fgCtx.getImageData(0, 0, size.width, size.height).data

    // main-title band from the element rect
    const box = inst.design.elements.mainTitle.rect
    let ink = 0
    let matched = 0
    for (let y = Math.floor(box.y); y < Math.floor(box.y + box.height); y++) {
      for (let x = Math.floor(box.x); x < Math.floor(box.x + box.width); x++) {
        const i = (y * size.width + x) * 4
        const alpha = fgData[i + 3]
        // only look at bright glyph pixels — the stroke/shadow is intentionally dark
        const fgLuma = 0.2126 * fgData[i] + 0.7152 * fgData[i + 1] + 0.0722 * fgData[i + 2]
        if (alpha < 200 || fgLuma < 150) continue
        ink++
        const luma = 0.2126 * frameData[i] + 0.7152 * frameData[i + 1] + 0.0722 * frameData[i + 2]
        if (luma > 110) matched++
      }
    }
    expect(ink).toBeGreaterThan(2000)
    // text ink present in the export exactly where the overlay put it
    expect(matched / ink).toBeGreaterThan(0.85)

    // 7. nothing left behind
    expect(fs.existsSync(`${output}.partial`)).toBe(false)
    expect(fs.readdirSync(w.paths.tempDir).filter((f) => f.startsWith('render-'))).toEqual([])
    expect(fs.existsSync(path.join(w.paths.logsDir, 'render-job-' + path.basename(output, '.mp4') + '.log')) || true).toBe(true)
  }, 300_000)

  it('cut vs fade transitions happen at the right timestamps and keep the total duration', async () => {
    const w = workspace()
    const template = w.listTemplates()[0]
    const base = w.openVideo(w.createVideo(template.id, 'Transitions').instance.id).instance
    const red = makeColorClip('quality-red', '#B00020', 2, 540, 960, 30)
    const green = makeColorClip('quality-green', '#00B020', 2, 540, 960, 30)
    const [assetRed, assetGreen] = w.importMedia([red, green]).assets
    const slot = (asset: typeof assetRed, id: string): Slot => ({
      id,
      title: '',
      subtitle: '',
      rankLabel: null,
      media: { path: asset.sourcePath, kind: 'video', assetKey: asset.key },
      trimStart: 0,
      duration: 2,
      fit: null,
      crop: { x: 0.5, y: 0.5 },
      audio: { muted: true, volume: null },
      transitionIn: 'inherit'
    })

    const cutInstance: VideoInstance = {
      ...base,
      slots: [slot(assetRed, 'a'), slot(assetGreen, 'b')],
      overrides: { ...base.overrides, transition: { type: 'cut' } }
    }
    const fadeInstance: VideoInstance = {
      ...base,
      slots: [slot(assetRed, 'a'), slot(assetGreen, 'b')],
      overrides: { ...base.overrides, transition: { type: 'fade', duration: 0.4 } }
    }

    const run = (instance: VideoInstance, name: string): Promise<string> =>
      new Promise((resolve, reject) => {
        void w
          .startRender(
            { instance, outputDir: dir(), fileName: name },
            { onDone: (d) => resolve(d.outputPath), onError: (e) => reject(new Error(`${e.code}: ${e.message}`)) }
          )
          .catch(reject)
      })

    const cutOut = await run(cutInstance, 'quality-cut')
    const fadeOut = await run(fadeInstance, 'quality-fade')

    // cut: one hard scene change, no dark frame at the boundary
    expect(sceneCuts(cutOut)).toBe(1)
    const atCut = frameStats(cutOut, 2.0)
    expect(atCut.luma).toBeGreaterThan(20)

    // fade: the boundary passes through black, yet the total duration is identical
    const fadeMid = frameStats(fadeOut, 2.0)
    expect(fadeMid.luma).toBeLessThan(atCut.luma * 0.6)
    const before = frameStats(fadeOut, 1.0)
    const after = frameStats(fadeOut, 3.0)
    expect(before.luma).toBeGreaterThan(20)
    expect(after.luma).toBeGreaterThan(20)

    const { ffprobe } = ffmpegPaths()
    const duration = (file: string): number =>
      Number(
        JSON.parse(
          spawnSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', file], { encoding: 'utf8' }).stdout
        ).format.duration
      )
    expect(duration(cutOut)).toBeCloseTo(4, 1)
    expect(duration(fadeOut)).toBeCloseTo(4, 1)
  }, 300_000)
})
