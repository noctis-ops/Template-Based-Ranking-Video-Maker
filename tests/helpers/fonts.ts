import path from 'node:path'
import { BUNDLED_FACES } from '@shared/fonts'
import { registerFonts } from '@main/services/rasterizer'

export const repoRoot = path.resolve(__dirname, '..', '..')
export const fontsDir = path.join(repoRoot, 'resources', 'fonts')
export const binDir = path.join(repoRoot, 'resources', 'bin')
export const fixturesDir = path.join(repoRoot, 'tests', 'fixtures')
export const outDir = path.join(repoRoot, 'tests', 'out')

export function registerTestFonts(): void {
  registerFonts(
    BUNDLED_FACES.map((spec) => ({ spec, absPath: path.join(fontsDir, spec.file) }))
  )
}

export function ffmpegPaths(): { ffmpeg: string; ffprobe: string } {
  const exe = process.platform === 'win32' ? '.exe' : ''
  return {
    ffmpeg: path.join(binDir, `ffmpeg${exe}`),
    ffprobe: path.join(binDir, `ffprobe${exe}`)
  }
}
