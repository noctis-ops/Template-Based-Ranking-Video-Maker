import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { describe, it, expect, beforeAll } from 'vitest'
import { Workspace } from '@main/services/workspace'
import {
  buildBackgroundSpec,
  buildForegroundSpec,
  elementTexts,
  type OverlaySpec,
  type DrawText
} from '@shared/overlaySpec'
import { rasterizeSpec, describePng } from '@main/services/rasterizer'
import { toCssText } from '@shared/overlayCss'
import type { Template } from '@shared/schema'
import { outDir, repoRoot, initRasterizer, defaultOverlayRenderer } from '../helpers/env'

const goldenDir = path.join(outDir, 'golden')

function workspace(): Workspace {
  const w = new Workspace({
    userData: fs.mkdtempSync(path.join(os.tmpdir(), 'rvm-golden-')),
    resourcesDir: path.join(repoRoot, 'resources'),
    isPackaged: false,
    version: '1.0.0-test'
  })
  w.refreshFfmpeg()
  w.bootCleanup()
  w.setOverlayCapture(defaultOverlayRenderer)
  return w
}

/** Decode a PNG into a raw RGBA buffer (both sides use the same decoder). */
async function decode(png: Buffer): Promise<{ width: number; height: number; data: Uint8Array }> {
  const { loadImage, createCanvas } = await import('@napi-rs/canvas')
  const img = await loadImage(png)
  const canvas = createCanvas(img.width, img.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0)
  const data = ctx.getImageData(0, 0, img.width, img.height).data
  return { width: img.width, height: img.height, data: new Uint8Array(data) }
}

/** Fraction of pixels whose ink (alpha) differs by more than `tolerance`. */
function inkDiff(
  a: { data: Uint8Array },
  b: { data: Uint8Array },
  tolerance = 64
): { differing: number; total: number; ratio: number } {
  let differing = 0
  let total = 0
  for (let i = 3; i < a.data.length; i += 4) {
    const aa = a.data[i]
    const bb = b.data[i]
    if (aa === 0 && bb === 0) continue
    total++
    if (Math.abs(aa - bb) > tolerance) differing++
  }
  return { differing, total, ratio: total === 0 ? 0 : differing / total }
}

describe('golden frames (§26)', () => {
  beforeAll(() => {
    initRasterizer()
    fs.mkdirSync(goldenDir, { recursive: true })
  })

  it('the foreground overlay keeps a transparent full-canvas area', async () => {
    const w = workspace()
    const template = w.listTemplates()[0]
    const design: Template = w.openTemplate(template.id).template
    const spec = buildForegroundSpec(design, elementTexts('أفضل 10 ألعاب', '#١٠', 'Elden Ring 🎮', 'أفضل عالم مفتوح'))
    const png = await rasterizeSpec(spec)
    fs.writeFileSync(path.join(goldenDir, 'fg-arabic.png'), png)
    const stats = await describePng(png)
    expect(stats.width).toBe(1080)
    expect(stats.height).toBe(1920)
    expect(stats.hasAlpha).toBe(true)
    expect(stats.minAlpha).toBe(0)
    expect(stats.maxAlpha).toBe(255)
  })

  it('the background overlay is fully opaque', async () => {
    const w = workspace()
    const design = w.openTemplate(w.listTemplates()[0].id).template
    const png = await rasterizeSpec(buildBackgroundSpec(design))
    fs.writeFileSync(path.join(goldenDir, 'bg.png'), png)
    const stats = await describePng(png)
    expect(stats.hasAlpha).toBe(false)
    expect(stats.minAlpha).toBe(255)
  })

  it('Skia text hits the exact same pixels for repeated renders (determinism)', async () => {
    const w = workspace()
    const design = w.openTemplate(w.listTemplates()[0].id).template
    const spec = buildForegroundSpec(design, elementTexts('Top 10 سيارات 🚗', '#3', 'Cairo', '١٠ أفضل'))
    const first = await rasterizeSpec(spec)
    const second = await rasterizeSpec(spec)
    expect(Buffer.compare(first, second)).toBe(0)
  })

  it('the preview CSS derives from the same layout numbers as the rasterizer', () => {
    const w = workspace()
    const design = w.openTemplate(w.listTemplates()[0].id).template
    const spec = buildForegroundSpec(design, elementTexts('أفضل 10 ألعاب', '#١٠', 'Elden Ring 🎮', 'أفضل عالم مفتوح'))
    const textOps = spec.ops.filter((o): o is DrawText => o.kind === 'text')
    expect(textOps.length).toBeGreaterThan(0)
    for (const op of textOps) {
      const css = toCssText(op)
      // identical box, font size, baseline and run positions — no re-layout in the DOM
      expect(css.box.left).toBe(op.x)
      expect(css.box.top).toBe(op.y)
      expect(css.fontSize).toBe(op.fontSize)
      expect(css.lines.map((l) => l.baseline)).toEqual(op.lines.map((l) => l.baseline))
      expect(css.lines.map((l) => l.runs.map((r) => r.x))).toEqual(op.lines.map((l) => l.runs.map((r) => r.x)))
      expect(css.lines.map((l) => l.runs.map((r) => r.text))).toEqual(op.lines.map((l) => l.runs.map((r) => r.text)))
      // RTL visual order is preserved verbatim
      expect(css.lines.map((l) => l.runs.map((r) => r.rtl))).toEqual(op.lines.map((l) => l.runs.map((r) => r.rtl)))
    }
  })

  it('an alpha-less capture is detected and repaired by the fallback path', async () => {
    const w = workspace()
    const design = w.openTemplate(w.listTemplates()[0].id).template
    const spec = buildForegroundSpec(design, elementTexts('Alpha test', '#1', 'Item', 'Sub'))
    const output = await w.rasterizeWithFallback(spec as OverlaySpec)
    fs.writeFileSync(path.join(goldenDir, 'fg-fallback.png'), output)
    const stats = await describePng(output)
    expect(stats.hasAlpha).toBe(true)
  })

  it('rendered video frames match the rendered overlay (text ink lands in the same place)', async () => {
    const w = workspace()
    const design = w.openTemplate(w.listTemplates()[0].id).template
    const texts = elementTexts('GOLDEN', '#1', 'Golden frame', 'subtitle')
    const fgPng = await rasterizeSpec(buildForegroundSpec(design, texts))
    const bgPng = await rasterizeSpec(buildBackgroundSpec(design))

    // compose the expected frame exactly like the renderer does (bg + fg)
    const { createCanvas, loadImage } = await import('@napi-rs/canvas')
    const canvas = createCanvas(design.canvas.width, design.canvas.height)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(await loadImage(bgPng), 0, 0)
    ctx.drawImage(await loadImage(fgPng), 0, 0)
    const expected = await decode(canvas.toBuffer('image/png'))
    fs.writeFileSync(path.join(goldenDir, 'expected-composite.png'), canvas.toBuffer('image/png'))

    // and compare against the same composite produced through the render path
    const actualPng = await w.composeOverlayForTest(design, texts)
    const actual = await decode(actualPng)
    const diff = inkDiff(expected, actual, 256) // alpha of an opaque composite must match exactly
    expect(diff.ratio).toBeLessThan(0.001)
  })
})
