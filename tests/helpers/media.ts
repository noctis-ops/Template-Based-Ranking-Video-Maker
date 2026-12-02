import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fixturesDir, ffmpegPaths } from './env'

export interface ClipSpec {
  name: string
  width: number
  height: number
  fps: number
  duration: number
  audio?: 'sine' | 'none' | 'mono44' | null
  codec?: 'libx264' | 'mpeg4' | 'libvpx-vp9'
  format?: 'mkv' | 'mp4' | 'webm' | 'mov' | 'avi'
  sar?: string
  color?: string
}

const cache = new Map<string, string>()

/** Build (or reuse) a deterministic lavfi fixture clip. */
export function makeClip(spec: ClipSpec): string {
  const key = JSON.stringify(spec)
  const cached = cache.get(key)
  if (cached && fs.existsSync(cached)) return cached
  fs.mkdirSync(fixturesDir, { recursive: true })
  const ext = spec.format ?? 'mkv'
  const out = path.join(fixturesDir, `${spec.name}.${ext}`)
  if (fs.existsSync(out)) {
    cache.set(key, out)
    return out
  }
  const { ffmpeg } = ffmpegPaths()
  const args = ['-hide_banner', '-y', '-v', 'error']
  const sarFilter = spec.sar ? `,setsar=${spec.sar}` : ''
  args.push(
    '-f',
    'lavfi',
    '-i',
    `testsrc2=size=${spec.width}x${spec.height}:rate=${spec.fps}:duration=${spec.duration}${sarFilter}`
  )
  const audio = spec.audio ?? 'sine'
  if (audio === 'sine') {
    args.push('-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${spec.duration}`)
  } else if (audio === 'mono44') {
    args.push('-f', 'lavfi', '-i', `sine=frequency=660:sample_rate=44100:duration=${spec.duration}`)
    args.push('-ac', '1')
  }
  const codec = spec.codec ?? 'libx264'
  args.push('-c:v', codec)
  if (codec === 'libx264') args.push('-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '30')
  if (codec === 'libvpx-vp9') args.push('-b:v', '1M', '-pix_fmt', 'yuv420p')
  if (audio !== 'none') args.push('-c:a', audio === 'mono44' ? 'aac' : 'aac', '-shortest')
  if (spec.color) args.unshift('-f', 'lavfi', '-i', `color=c=${spec.color}:s=${spec.width}x${spec.height}:r=${spec.fps}:d=${spec.duration}`)
  args.push(out)
  const res = spawnSync(ffmpeg, args, { encoding: 'utf8' })
  if (res.status !== 0) throw new Error(`fixture ${spec.name} failed: ${res.stderr}`)
  cache.set(key, out)
  return out
}

/** A silent, colour-constant clip — used for colour validation (OVC). */
export function makeColorClip(
  name: string,
  color: string,
  duration = 2,
  width = 540,
  height = 960,
  fps = 30
): string {
  return makeClip({ name, width, height, fps, duration, audio: 'none', color })
}

export function makePng(name: string, width: number, height: number, color = '#2ECC71'): string {
  fs.mkdirSync(fixturesDir, { recursive: true })
  const out = path.join(fixturesDir, `${name}.png`)
  if (fs.existsSync(out)) return out
  const { ffmpeg } = ffmpegPaths()
  const res = spawnSync(
    ffmpeg,
    ['-hide_banner', '-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=${width}x${height}:d=1`, '-frames:v', '1', out],
    { encoding: 'utf8' }
  )
  if (res.status !== 0) throw new Error(`png fixture failed: ${res.stderr}`)
  return out
}

/** Audio file used as background music in tests. */
export function makeMusic(name = 'music', duration = 6): string {
  fs.mkdirSync(fixturesDir, { recursive: true })
  const out = path.join(fixturesDir, `${name}.m4a`)
  if (fs.existsSync(out)) return out
  const { ffmpeg } = ffmpegPaths()
  const res = spawnSync(
    ffmpeg,
    ['-hide_banner', '-y', '-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=220:sample_rate=48000:duration=${duration}`, '-c:a', 'aac', out],
    { encoding: 'utf8' }
  )
  if (res.status !== 0) throw new Error(`music fixture failed: ${res.stderr}`)
  return out
}

/** Mean luminance + unique-colour estimate of one frame (0–255). */
export function frameStats(file: string, time: number): { luma: number; nonBlack: number } {
  const { ffmpeg } = ffmpegPaths()
  const size = { w: 270, h: 480 }
  const raw = spawnSync(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-ss',
      String(time),
      '-i',
      file,
      '-frames:v',
      '1',
      '-vf',
      `scale=${size.w}:${size.h}`,
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-'
    ],
    { encoding: 'buffer', maxBuffer: 8 << 20 }
  )
  const buf = raw.stdout as unknown as Buffer
  if (!buf || buf.length < size.w * size.h * 3) throw new Error('frame extraction failed')
  let sum = 0
  let nonBlack = 0
  for (let i = 0; i < buf.length; i += 3) {
    const l = 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]
    sum += l
    if (l > 24) nonBlack++
  }
  const pixels = buf.length / 3
  return { luma: sum / pixels, nonBlack: nonBlack / pixels }
}

/** Mean absolute sample difference between the audio at two timestamps (sync probe). */
export function audioEnvelope(file: string, windowSec = 0.15): number[] {
  const { ffmpeg } = ffmpegPaths()
  const res = spawnSync(
    ffmpeg,
    ['-hide_banner', '-loglevel', 'error', '-i', file, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'],
    { encoding: 'buffer', maxBuffer: 256 << 20 }
  )
  const buf = res.stdout as unknown as Buffer
  const samples = new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 2))
  const perWindow = Math.max(1, Math.round(windowSec * 8000))
  const out: number[] = []
  for (let i = 0; i + perWindow <= samples.length; i += perWindow) {
    let peak = 0
    for (let j = i; j < i + perWindow; j++) peak = Math.max(peak, Math.abs(samples[j]))
    out.push(peak / 32768)
  }
  return out
}

/** Frames of `file` whose brightest content differs from the previous frame (cut detection). */
export function sceneCuts(file: string): number {
  const { ffmpeg } = ffmpegPaths()
  const res = spawnSync(
    ffmpeg,
    ['-hide_banner', '-nostats', '-i', file, '-vf', 'select=gt(scene\\,0.4),showinfo', '-f', 'null', '-'],
    { encoding: 'utf8' }
  )
  return (res.stderr.match(/pts_time:/g) ?? []).length
}
