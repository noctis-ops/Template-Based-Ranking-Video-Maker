import fs from 'node:fs'
import path from 'node:path'
import { createCanvas, GlobalFonts, loadImage as skiaLoadImage } from '@napi-rs/canvas'
import type { OverlaySpec } from '@shared/overlaySpec'
import { drawSpec } from '@shared/previewDraw'
import type { FontFaceSpec } from '@shared/fonts'

const registered = new Set<string>()

/** Image loader handed to the shared drawing routine. */
export const skiaImageLoader = async (src: string): Promise<unknown | null> => {
  try {
    return await skiaLoadImage(src)
  } catch {
    return null
  }
}

export interface RasterFont {
  spec: FontFaceSpec
  /** absolute path to the .ttf/.otf/woff2 file */
  absPath: string
}

/** Register every font file once per process. */
export function registerFonts(faces: RasterFont[]): void {
  for (const face of faces) {
    const key = `${face.spec.family}|${face.spec.weight}|${face.absPath}`
    if (registered.has(key)) continue
    if (!fs.existsSync(face.absPath)) continue
    const family = `${face.spec.family} ${face.spec.weight}`
    if (!GlobalFonts.has(family)) {
      GlobalFonts.registerFromPath(face.absPath, family)
    }
    registered.add(key)
  }
}

export function clearRegisteredFonts(): void {
  registered.clear()
}

/** Draw a spec with Skia and return a PNG buffer (thumbnails, previews, fallback). */
export async function rasterizeSpec(spec: OverlaySpec, compose: Buffer[] = []): Promise<Buffer> {
  const canvas = createCanvas(spec.width, spec.height)
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, spec.width, spec.height)
  for (const buf of compose) {
    const img = await skiaImageLoader(buf as unknown as string)
    if (img) ctx.drawImage(img as never, 0, 0)
  }
  await drawSpec(ctx as never, spec, skiaImageLoader)
  return canvas.toBuffer('image/png')
}

/**
 * §15.2 verification/fallback: measure min/max alpha of a rendered PNG.
 * A spec whose capture lost its alpha channel would produce alpha === 255 everywhere.
 */
export async function describePng(buf: Buffer): Promise<{
  width: number
  height: number
  hasAlpha: boolean
  minAlpha: number
  maxAlpha: number
}> {
  const img = await skiaLoadImage(buf)
  const canvas = createCanvas(img.width, img.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0)
  const data = ctx.getImageData(0, 0, img.width, img.height).data
  let min = 255
  let max = 0
  for (let i = 3; i < data.length; i += 4) {
    const a = data[i]
    if (a < min) min = a
    if (a > max) max = a
  }
  return { width: img.width, height: img.height, hasAlpha: min < 255, minAlpha: min, maxAlpha: max }
}

/**
 * Alpha-by-difference fallback: when a capture path cannot produce transparency,
 * render the spec twice (on black and on white) and derive the alpha mask from the
 * per-pixel difference:  alpha = 1 - (white - black),  colour = black / alpha.
 */
export async function rasterizeWithAlphaFallback(spec: OverlaySpec): Promise<Buffer> {
  const size = { width: spec.width, height: spec.height }
  const black = createCanvas(size.width, size.height)
  const bctx = black.getContext('2d')
  bctx.fillStyle = '#000000'
  bctx.fillRect(0, 0, size.width, size.height)
  await drawSpec(bctx, spec, skiaImageLoader)

  const white = createCanvas(size.width, size.height)
  const wctx = white.getContext('2d')
  wctx.fillStyle = '#FFFFFF'
  wctx.fillRect(0, 0, size.width, size.height)
  await drawSpec(wctx, spec, skiaImageLoader)

  const a = bctx.getImageData(0, 0, size.width, size.height)
  const b = wctx.getImageData(0, 0, size.width, size.height)
  const out = createCanvas(size.width, size.height)
  const octx = out.getContext('2d')
  const target = octx.createImageData(size.width, size.height)
  for (let i = 0; i < a.data.length; i += 4) {
    const diff = (b.data[i] - a.data[i]) / 255 // 0 → opaque, 1 → transparent
    const alpha = Math.round(Math.min(1, Math.max(0, 1 - diff)) * 255)
    const scale = alpha === 0 ? 0 : 255 / alpha
    target.data[i] = Math.min(255, Math.round(a.data[i] * scale))
    target.data[i + 1] = Math.min(255, Math.round(a.data[i + 1] * scale))
    target.data[i + 2] = Math.min(255, Math.round(a.data[i + 2] * scale))
    target.data[i + 3] = alpha
  }
  octx.putImageData(target, 0, 0)
  return out.toBuffer('image/png')
}

/** §13.4 representative-frame thumbnail with a thumbnail-friendly fallback. */
export async function writePngFile(filePath: string, buf: Buffer): Promise<void> {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true })
  await fs.promises.writeFile(filePath, buf)
}

export { drawSpec }
