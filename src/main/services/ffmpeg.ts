import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export interface FfmpegPaths {
  ffmpeg: string
  ffprobe: string
  source: 'override' | 'bundled' | 'dev'
  version?: string
}

export interface FfmpegStatus {
  ok: boolean
  ffmpegPath: string | null
  ffprobePath: string | null
  version: string | null
  error: string | null
  source: FfmpegPaths['source'] | null
}

export class FfmpegError extends Error {
  code: string
  detail: string
  constructor(code: string, message: string, detail = '') {
    super(message)
    this.code = code
    this.detail = detail
  }
}

const EXE = process.platform === 'win32' ? '.exe' : ''

function exists(p: string | null | undefined): p is string {
  return !!p && fs.existsSync(p)
}

/**
 * §33.7 — resolution order: explicit override → bundled resources/bin → dev build.
 * There is deliberately **no PATH search**.
 */
export function locateFfmpeg(candidates: {
  override?: string | null
  bundledDirs: string[]
}): FfmpegPaths | null {
  const { override, bundledDirs } = candidates
  const check = (dir: string, source: FfmpegPaths['source']): FfmpegPaths | null => {
    const ffmpeg = path.join(dir, `ffmpeg${EXE}`)
    const ffprobe = path.join(dir, `ffprobe${EXE}`)
    if (exists(ffmpeg) && exists(ffprobe)) return { ffmpeg, ffprobe, source }
    return null
  }
  if (override) {
    const dir = fs.existsSync(override) && fs.statSync(override).isFile()
      ? path.dirname(override)
      : override
    const found = check(dir, 'override')
    if (found) return found
  }
  for (const dir of bundledDirs) {
    const found = check(dir, dir.includes('node_modules') ? 'dev' : 'bundled')
    if (found) return found
  }
  return null
}

/** Blocking call with a hard timeout (capability checks, ffprobe). */
export function runSync(
  bin: string,
  args: string[],
  timeoutMs = 15_000
): { code: number; stdout: string; stderr: string } {
  const res = spawnSync(bin, args, {
    timeout: timeoutMs,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024
  })
  return {
    code: res.status ?? -1,
    stdout: typeof res.stdout === 'string' ? res.stdout : '',
    stderr: typeof res.stderr === 'string' ? res.stderr : (res.error?.message ?? '')
  }
}

export function probeVersion(paths: FfmpegPaths): FfmpegStatus {
  try {
    const res = runSync(paths.ffmpeg, ['-version'], 15_000)
    if (res.code !== 0) {
      return {
        ok: false,
        ffmpegPath: paths.ffmpeg,
        ffprobePath: paths.ffprobe,
        version: null,
        error: 'ffmpeg -version failed — the binary looks broken.',
        source: paths.source
      }
    }
    const version = (res.stdout.split('\n')[0] ?? '').trim()
    return {
      ok: true,
      ffmpegPath: paths.ffmpeg,
      ffprobePath: paths.ffprobe,
      version,
      error: null,
      source: paths.source
    }
  } catch (err) {
    return {
      ok: false,
      ffmpegPath: paths.ffmpeg,
      ffprobePath: paths.ffprobe,
      version: null,
      error: (err as Error).message,
      source: paths.source
    }
  }
}

export interface FfmpegCapabilities {
  version: string
  /** FFmpeg ≥ 5 accepts `-fps_mode cfr`; older builds only `-vsync cfr` */
  modernFpsMode: boolean
  features: Set<string>
  filters: Set<string>
  encoders: Set<string>
  decoders: Set<string>
  /** `amix` gained the `normalize` option in FFmpeg 5.1 */
  modernAmix: boolean
}

let capabilitiesCache: FfmpegCapabilities | null = null

/**
 * §8 / §24.2 — capability check at boot. FFmpeg 4.x and 7.x differ in a couple of
 * option names (`-fps_mode` vs `-vsync`), so the builder adapts to the real build.
 */
export function getCapabilities(bin: string): FfmpegCapabilities {
  if (capabilitiesCache) return capabilitiesCache
  const versionRes = runSync(bin, ['-version'], 15_000)
  const versionLine = (versionRes.stdout.split('\n')[0] ?? '').trim()
  const filters = new Set<string>()
  const encoders = new Set<string>()
  const decoders = new Set<string>()
  const parseTable = (output: string, target: Set<string>) => {
    for (const line of output.split('\n')) {
      // table rows look like "  T..  name  description" or " V....D name"
      const m = /^\s*[A-Z.]{2,6}\s+(\S+)\s+/.exec(line)
      if (m) target.add(m[1])
    }
  }
  parseTable(runSync(bin, ['-hide_banner', '-filters'], 30_000).stdout, filters)
  parseTable(runSync(bin, ['-hide_banner', '-encoders'], 30_000).stdout, encoders)
  parseTable(runSync(bin, ['-hide_banner', '-decoders'], 30_000).stdout, decoders)
  const features = new Set<string>()
  if (/--enable-gpl/.test(versionRes.stdout)) features.add('gpl')
  // ask FFmpeg itself instead of guessing from the version string
  const fpsModeProbe = runSync(bin, ['-hide_banner', '-fps_mode', 'cfr', '-version'], 15_000)
  const modernFpsMode = !/Unrecognized option/i.test(fpsModeProbe.stderr)
  // probe `amix=normalize` with a real run — 4.x rejects the option
  const amixProbe = runSync(
    bin,
    [
      '-hide_banner',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=stereo:d=0.2',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=stereo:d=0.2',
      '-filter_complex',
      '[0:a][1:a]amix=inputs=2:normalize=0[m]',
      '-map',
      '[m]',
      '-t',
      '0.1',
      '-f',
      'null',
      '-'
    ],
    20_000
  )
  const modernAmix = amixProbe.code === 0 && !/Error initializing filter/i.test(amixProbe.stderr)
  capabilitiesCache = { version: versionLine, modernFpsMode, features, filters, encoders, decoders, modernAmix }
  return capabilitiesCache
}

export interface ProbeStream {
  index: number
  codec_name?: string
  codec_type?: string
  width?: number
  height?: number
  avg_frame_rate?: string
  r_frame_rate?: string
  sample_aspect_ratio?: string
  pix_fmt?: string
  color_transfer?: string
  color_primaries?: string
  bit_rate?: string
  duration?: string
  tags?: Record<string, string>
  side_data_list?: { rotation?: number; [k: string]: unknown }[]
  disposition?: Record<string, number>
}

export interface ProbeResult {
  streams: ProbeStream[]
  format: {
    duration?: string
    size?: string
    format_name?: string
    tags?: Record<string, string>
  }
}

export function probeFile(ffprobe: string, file: string): ProbeResult {
  const res = runSync(
    ffprobe,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
    30_000
  )
  if (res.code !== 0) {
    throw new FfmpegError('E_FFPROBE_FAILED', 'The media file could not be analysed.', res.stderr.trim())
  }
  try {
    return JSON.parse(res.stdout) as ProbeResult
  } catch (err) {
    throw new FfmpegError('E_FFPROBE_FAILED', 'ffprobe returned invalid data.', String(err))
  }
}

export interface RunOptions {
  onProgress?: (line: string, parsed: ProgressSnapshot) => void
  onStderr?: (line: string) => void
  /** resolved when the process exits 0 */
  signal?: AbortSignal
}

export interface ProgressSnapshot {
  outTimeUs: number | null
  frame: number | null
  fps: number | null
  speed: number | null
  bitrate: string | null
  progress: string | null
}

/**
 * Spawn ffmpeg with an argument array (`shell:false`), stream `-progress pipe:1`
 * lines to the caller and keep the last stderr lines for error reporting.
 */
export class FfmpegRunner {
  private child: ChildProcessWithoutNullStreams | null = null
  private stderrTail: string[] = []
  private aborted = false

  get running(): boolean {
    return this.child !== null
  }

  get tail(): string[] {
    return this.stderrTail.slice(-200)
  }

  async run(bin: string, args: string[], opts: RunOptions = {}): Promise<void> {
    if (this.child) throw new FfmpegError('E_RENDER_BUSY', 'Another render is already running.')
    const child = spawn(bin, args, { shell: false, windowsHide: true })
    this.child = child
    this.stderrTail = []
    let stdoutBuffer = ''
    let stderrBuffer = ''

    const detachAbort = () => {
      if (opts.signal) opts.signal.removeEventListener('abort', onAbort)
    }
    const onAbort = () => {
      this.aborted = true
      this.cancel()
    }
    opts.signal?.addEventListener('abort', onAbort, { once: true })

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')

    child.stdout.on('data', (chunk: string) => {
      stdoutBuffer += chunk
      const lines = stdoutBuffer.split('\n')
      stdoutBuffer = lines.pop() ?? ''
      let snapshot = emptyProgress()
      for (const line of lines) {
        const [key, value] = splitProgress(line)
        if (!key) continue
        snapshot = mergeProgress(snapshot, key, value)
        if (key === 'progress') {
          opts.onProgress?.(line, snapshot)
          snapshot = emptyProgress()
        }
      }
    })

    child.stderr.on('data', (chunk: string) => {
      stderrBuffer += chunk
      const lines = stderrBuffer.split('\n')
      stderrBuffer = lines.pop() ?? ''
      for (const line of lines) {
        this.stderrTail.push(line)
        if (this.stderrTail.length > 200) this.stderrTail.shift()
        opts.onStderr?.(line)
      }
    })

    const code: number = await new Promise((resolve, reject) => {
      child.on('error', (err) => reject(new FfmpegError('E_FFMPEG_FAILED', 'FFmpeg could not be started.', String(err))))
      child.on('close', (exitCode) => resolve(exitCode ?? -1))
    })
    detachAbort()
    this.child = null

    if (this.aborted || opts.signal?.aborted) {
      throw new FfmpegError('E_CANCELLED', 'Export cancelled.', this.stderrTail.join('\n'))
    }
    if (code !== 0) {
      throw new FfmpegError(
        'E_FFMPEG_FAILED',
        'FFmpeg failed to process the video.',
        this.stderrTail.slice(-25).join('\n')
      )
    }
  }

  /** §15.5 — gentle 'q' then SIGKILL after 1.5s. */
  cancel(): void {
    const child = this.child
    if (!child) return
    this.aborted = true
    try {
      if (child.stdin.writable) {
        child.stdin.write('q')
        child.stdin.end()
      }
    } catch {
      /* already closed */
    }
    const killer = setTimeout(() => {
      if (this.child === child) child.kill('SIGKILL')
    }, 1500)
    killer.unref?.()
    child.on('close', () => clearTimeout(killer))
  }
}

function splitProgress(line: string): [string, string] {
  const idx = line.indexOf('=')
  if (idx < 0) return ['', '']
  return [line.slice(0, idx).trim(), line.slice(idx + 1).trim()]
}

function emptyProgress(): ProgressSnapshot {
  return { outTimeUs: null, frame: null, fps: null, speed: null, bitrate: null, progress: null }
}

function mergeProgress(snap: ProgressSnapshot, key: string, value: string): ProgressSnapshot {
  const num = (v: string): number | null => {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  const next = { ...snap }
  if (key === 'out_time_us') next.outTimeUs = num(value)
  if (key === 'frame') next.frame = num(value)
  if (key === 'fps') next.fps = num(value)
  if (key === 'speed') next.speed = value.endsWith('x') ? num(value.slice(0, -1)) : num(value)
  if (key === 'bitrate') next.bitrate = value
  if (key === 'progress') next.progress = value
  return next
}
