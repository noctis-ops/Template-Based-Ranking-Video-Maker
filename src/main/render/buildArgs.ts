import type { Template } from '@shared/schema'

export interface SegmentInput {
  backgroundPng: string
  foregroundPng: string
  clip: { path: string; kind: 'video' | 'image'; trimStart: number; hasAudio?: boolean } | null
  duration: number
  fps: number
  canvas: { width: number; height: number }
  videoBox: { x: number; y: number; width: number; height: number }
  fit: 'fill' | 'fit'
  crop: { x: number; y: number }
  muted: boolean
  volume: number
  /** fade-through-black in/out windows (seconds, already clamped to 40%) */
  fadeIn: number
  fadeOut: number
  output: string
}

/** §15.3 — output spec shared by segments and the final encode. */
export function qualityArgs(render: Template['render'], fps: number): string[] {
  return [
    '-c:v',
    'libx264',
    '-preset',
    render.preset,
    '-crf',
    String(render.crf),
    '-profile:v',
    'high',
    '-pix_fmt',
    'yuv420p',
    '-g',
    String(Math.round(fps * 2)),
    '-sc_threshold',
    '0',
    '-maxrate',
    '16M',
    '-bufsize',
    '32M',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-colorspace',
    'bt709',
    '-color_range',
    'tv'
  ]
}

function n(v: number): string {
  // deterministic, locale-independent, no exponent notation
  return Number(v.toFixed(6)).toString()
}

/** Video filter graph for one slot. All paths are inputs (never text in the graph). */
export function buildSegmentFilter(input: SegmentInput): string {
  const { canvas, videoBox, fps, duration } = input
  const parts: string[] = []
  parts.push(`[0:v]format=gbrp[bg]`)

  const fades: string[] = []
  if (input.fadeIn > 0) {
    fades.push(`fade=t=in:st=0:d=${n(input.fadeIn)}:color=black`)
  }
  if (input.fadeOut > 0) {
    fades.push(`fade=t=out:st=${n(duration - input.fadeOut)}:d=${n(input.fadeOut)}:color=black`)
  }
  const fadeChain = fades.length ? `${fades.join(',')},` : ''

  if (input.clip) {
    const note = input.clip.kind === 'image' ? 'image' : 'video'
    const fitFilter =
      input.fit === 'fill'
        ? `scale=${videoBox.width}:${videoBox.height}:force_original_aspect_ratio=increase:flags=bicubic,` +
          `crop=${videoBox.width}:${videoBox.height}:(iw-ow)*${n(input.crop.x)}:(ih-oh)*${n(input.crop.y)}`
        : `scale=${videoBox.width}:${videoBox.height}:force_original_aspect_ratio=decrease:flags=bicubic`
    void note
    parts.push(
      `[1:v]fps=${fps},setpts=PTS-STARTPTS,scale=iw*sar:ih,setsar=1,${fitFilter},setsar=1,format=gbrp[vid]`
    )
    parts.push(
      `[bg][vid]overlay=x=${videoBox.x}+(${videoBox.width}-w)/2:y=${videoBox.y}+(${videoBox.height}-h)/2:format=gbrp[c1]`
    )
    parts.push(`[c1][2:v]overlay=0:0:format=auto[c2]`)
    parts.push(
      `[c2]${fadeChain}scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]`
    )
  } else {
    parts.push(`[bg][2:v]overlay=0:0:format=auto[c2]`)
    parts.push(`[c2]${fadeChain}scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]`)
  }
  parts.push(buildAudioFilter(input))
  void canvas
  return parts.join(';')
}

export function buildAudioFilter(input: SegmentInput): string {
  const { duration } = input
  const silence = `anullsrc=r=48000:cl=stereo,atrim=duration=${n(duration)},asetpts=PTS-STARTPTS[a]`
  if (!input.clip || input.clip.kind !== 'video' || input.muted || input.clip.hasAudio === false) return silence
  const fades: string[] = []
  const win = Math.max(input.fadeIn, input.fadeOut)
  if (input.fadeIn > 0) fades.push(`afade=t=in:st=0:d=${n(input.fadeIn)}`)
  if (input.fadeOut > 0) fades.push(`afade=t=out:st=${n(duration - input.fadeOut)}:d=${n(input.fadeOut)}`)
  const fadeChain = fades.length ? `${fades.join(',')},` : ''
  void win
  // `apad` without options works on every supported FFmpeg build (4.x → 8.x);
  // the second `atrim` pins the segment audio to exactly its picture duration.
  return (
    `[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${n(input.volume)},` +
    `atrim=duration=${n(duration)},apad,atrim=duration=${n(duration)},asetpts=PTS-STARTPTS,${fadeChain}` +
    `asetpts=PTS-STARTPTS[a]`
  )
}

export interface BuildEnv {
  /** FFmpeg ≥ 5 uses `-fps_mode cfr`; older builds use `-vsync cfr` */
  modernFpsMode: boolean
  /** FFmpeg ≥ 5.1 supports `amix=normalize=0`; 4.x always normalises */
  modernAmix: boolean
}

const DEFAULT_ENV: BuildEnv = { modernFpsMode: true, modernAmix: true }

/** Complete ffmpeg argv for one slot segment (PCM audio → no AAC priming gaps). */
export function buildSegmentArgs(
  input: SegmentInput,
  render: Template['render'],
  env: BuildEnv = DEFAULT_ENV
): string[] {
  const { fps, duration } = input
  const args: string[] = ['-hide_banner', '-y', '-nostdin', '-progress', 'pipe:1', '-nostats']
  args.push('-loop', '1', '-framerate', String(fps), '-t', n(duration), '-i', input.backgroundPng)
  if (input.clip && input.clip.kind === 'video') {
    args.push('-ss', n(input.clip.trimStart), '-t', n(duration), '-i', input.clip.path)
  } else if (input.clip && input.clip.kind === 'image') {
    args.push('-loop', '1', '-framerate', String(fps), '-t', n(duration), '-i', input.clip.path)
  } else {
    // keep the input index stable: a 1×1 transparent placeholder is unnecessary,
    // the filter graph only references [1:*] when a clip exists.
    args.push('-f', 'lavfi', '-i', 'color=c=black@0.0:s=2x2:r=1:d=0.04')
  }
  args.push('-loop', '1', '-framerate', String(fps), '-t', n(duration), '-i', input.foregroundPng)
  args.push('-filter_complex', buildSegmentFilter(input))
  args.push('-map', '[v]', '-map', '[a]')
  args.push(...(env.modernFpsMode ? ['-fps_mode', 'cfr'] : ['-vsync', 'cfr']), '-r', String(fps))
  args.push(...qualityArgs(render, fps))
  args.push('-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2')
  // `-frames:v` pins the segment to exactly duration*fps frames — without it the
  // extra input frames can leak one frame past `-t` and every boundary drifts.
  args.push('-frames:v', String(Math.max(1, Math.round(duration * fps))))
  args.push('-t', n(duration), '-f', 'matroska', input.output)
  return args
}

export interface FinalInput {
  listFile: string
  outputPartial: string
  totalDuration: number
  fps: number
  music: { path: string; loop: boolean; volume: number; fadeOutSec: number } | null
  render: Template['render']
}

/** Final assembly: concat segments → (mix music) → H.264/AAC MP4 with faststart. */
export function buildFinalArgs(input: FinalInput, env: BuildEnv = DEFAULT_ENV): string[] {
  const args: string[] = ['-hide_banner', '-y', '-nostdin', '-progress', 'pipe:1', '-nostats']
  args.push('-f', 'concat', '-safe', '0', '-i', input.listFile)
  if (input.music) {
    if (input.music.loop) args.push('-stream_loop', '-1')
    args.push('-i', input.music.path)
    const fade =
      input.music.fadeOutSec > 0
        ? `,afade=t=out:st=${n(Math.max(0, input.totalDuration - input.music.fadeOutSec))}:d=${n(
            input.music.fadeOutSec
          )}`
        : ''
    args.push(
      '-filter_complex',
      `[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${n(
        input.music.volume
      )}${fade}[m];[0:a][m]amix=inputs=2:duration=first${env.modernAmix ? ':normalize=0' : ''}:dropout_transition=0,alimiter=limit=0.95[a]`
    )
    args.push('-map', '0:v', '-map', '[a]')
  } else {
    args.push('-map', '0:v', '-map', '0:a')
  }
  args.push('-c:v', 'copy')
  // Matroska segments store millisecond timestamps, so the concat boundary can sit
  // 0.3ms off the frame grid. Quantising the MP4 track to the frame rate keeps the
  // frame timestamps exact (ffprobe then reports e.g. 30/1 and a clean duration).
  if (Number.isInteger(input.fps) && input.fps > 0) {
    args.push('-video_track_timescale', String(input.fps))
  }
  args.push('-c:a', 'aac', '-b:a', input.render.audioBitrate, '-ar', '48000', '-ac', '2')
  args.push('-movflags', '+faststart')
  args.push('-t', n(input.totalDuration))
  args.push('-f', 'mp4', input.outputPartial)
  return args
}

export interface ProbeArgsResult {
  args: string[]
}

export function buildProbeArgs(file: string): string[] {
  return [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    '-of',
    'json',
    file
  ]
}

export interface ThumbnailArgs {
  input: string
  output: string
  duration: number
  kind: 'video' | 'image'
  seek: number
}

export function buildThumbnailArgs(t: ThumbnailArgs): string[] {
  const args = ['-hide_banner', '-y', '-nostdin', '-v', 'error']
  if (t.kind === 'video') args.push('-ss', n(Math.max(0, t.seek)))
  args.push('-i', t.input)
  args.push('-frames:v', '1', '-vf', 'scale=320:-2:flags=bicubic')
  args.push('-q:v', '3', '-f', 'image2', '-update', '1', t.output)
  return args
}

export interface ProxyArgs {
  input: string
  output: string
  trimStart: number
  duration: number
}

/** §13.5 — lightweight H.264 proxy for the `<video>` preview. */
export function buildProxyArgs(p: ProxyArgs): string[] {
  const args = ['-hide_banner', '-y', '-nostdin', '-v', 'error']
  args.push('-ss', n(p.trimStart), '-t', n(p.duration), '-i', p.input)
  args.push(
    '-vf',
    'scale=720:720:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30,format=yuv420p'
  )
  args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-g', '30', '-pix_fmt', 'yuv420p')
  args.push('-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-ar', '48000')
  args.push('-movflags', '+faststart', '-f', 'mp4', p.output)
  return args
}

/** Capability probe used at boot (§8 / §24.2). */
export function buildCapabilitiesFilter(): string {
  return 'null'
}
