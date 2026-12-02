import path from 'node:path'
import { createCanvas } from '@napi-rs/canvas'
import { BUNDLED_FACES } from '@shared/fonts'
import { setMeasuringContext } from '@shared/overlaySpec'
import { registerFonts } from '@main/services/rasterizer'
import type { FfmpegPaths } from '@main/services/ffmpeg'

export const repoRoot = path.resolve(__dirname, '..', '..')
export const fontsDir = path.join(repoRoot, 'resources', 'fonts')
export const binDir = path.join(repoRoot, 'resources', 'bin')
export const fixturesDir = path.join(repoRoot, 'tests', 'fixtures')
export const outDir = path.join(repoRoot, 'tests', 'out')

let initialised = false

/** Fonts + shared measuring context — mandatory before any overlay work. */
export function initRasterizer(): void {
  if (initialised) return
  registerFonts(BUNDLED_FACES.map((spec) => ({ spec, absPath: path.join(fontsDir, spec.file) })))
  const ctx = createCanvas(1, 1).getContext('2d')
  setMeasuringContext({
    measureText: (t: string) => ctx.measureText(t),
    set font(v: string) {
      ctx.font = v
    },
    get font() {
      return ctx.font
    }
  })
  initialised = true
}

export function ffmpegPaths(): FfmpegPaths {
  const exe = process.platform === 'win32' ? '.exe' : ''
  return {
    ffmpeg: path.join(binDir, `ffmpeg${exe}`),
    ffprobe: path.join(binDir, `ffprobe${exe}`),
    source: 'dev'
  }
}

/**
 * Point the render pipeline at the shared drawing routine (the Skia-backed
 * stand-in for the Chromium capture that the app uses at export time).
 */
export async function defaultOverlayRenderer(spec: import('@shared/overlaySpec').OverlaySpec): Promise<{
  png: Buffer
  via: string
}> {
  const { rasterizeWithAlphaFallback } = await import('@main/services/rasterizer')
  return { png: await rasterizeWithAlphaFallback(spec), via: 'skia' }
}
