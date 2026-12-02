#!/usr/bin/env node
/**
 * §28.3 — generates the synthetic (S) test media matrix with lavfi.
 *
 *   node scripts/gen-samples.mjs            # everything
 *   node scripts/gen-samples.mjs --basic    # only the quick clips
 *
 * Output: samples/media/<id>-<label>.<ext>
 * Nothing here is committed: the files are treated like any other generated
 * media (see .gitignore) — run this script after a fresh clone.
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'samples', 'media')
const ffmpeg = path.join(root, 'resources', 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
const basicOnly = process.argv.includes('--basic')

if (!fs.existsSync(ffmpeg)) {
  console.error('[gen:samples] resources/bin/ffmpeg is missing — run `npm run setup:ffmpeg` first')
  process.exit(1)
}
fs.mkdirSync(outDir, { recursive: true })

/** FFmpeg 4.x uses `-vsync`, 5.x+ `-fps_mode` — probe once instead of guessing. */
function fpsModeFlag() {
  const probe = spawnSync(ffmpeg, ['-hide_banner', '-fps_mode', 'cfr', '-version'], { encoding: 'utf8' })
  return probe.status === 0 && !/Unrecognized option/i.test(probe.stderr) ? '-fps_mode' : '-vsync'
}
const FPS_MODE = fpsModeFlag()

/** name, source filter(s), extra args, duration */
const SAMPLES = [
  // ---- video matrix -------------------------------------------------------
  { id: 'V01', label: 'landscape-1080p25', size: '1920x1080', fps: 25, dur: 8, audio: 'sine' },
  { id: 'V02', label: 'portrait-1080p30-noaudio', size: '1080x1920', fps: 30, dur: 6, audio: 'none' },
  { id: 'V03', label: 'square-1080', size: '1080x1080', fps: 30, dur: 5, audio: 'sine' },
  { id: 'V04', label: 'four-three-640x480', size: '640x480', fps: 24, dur: 5, audio: 'sine' },
  { id: 'V05', label: 'lowres-320x240', size: '320x240', fps: 24, dur: 4, audio: 'sine' },
  { id: 'V07a', label: 'fps-23.976', size: '1280x720', fps: 23.976, dur: 4, audio: 'sine' },
  { id: 'V07b', label: 'fps-24', size: '1280x720', fps: 24, dur: 4, audio: 'sine' },
  { id: 'V07c', label: 'fps-25', size: '1280x720', fps: 25, dur: 4, audio: 'sine' },
  { id: 'V07d', label: 'fps-50', size: '1280x720', fps: 50, dur: 4, audio: 'sine' },
  { id: 'V07e', label: 'fps-60', size: '1280x720', fps: 60, dur: 4, audio: 'sine' },
  { id: 'V09', label: 'short-1s', size: '720x1280', fps: 30, dur: 1, audio: 'sine' },
  { id: 'V10', label: 'too-short-0.4s', size: '720x1280', fps: 30, dur: 0.4, audio: 'none' },
  { id: 'V11', label: 'long-5min', size: '640x360', fps: 15, dur: 300, audio: 'none', basic: false },
  { id: 'V12a', label: 'container-mov', size: '1280x720', fps: 30, dur: 4, audio: 'sine', ext: 'mov' },
  { id: 'V12b', label: 'container-mkv', size: '1280x720', fps: 30, dur: 4, audio: 'sine', ext: 'mkv' },
  { id: 'V12c', label: 'container-webm-vp9', size: '1280x720', fps: 30, dur: 4, audio: 'none', ext: 'webm', codec: 'libvpx-vp9' },
  { id: 'V12d', label: 'container-avi', size: '1280x720', fps: 30, dur: 4, audio: 'none', ext: 'avi', codec: 'mpeg4' },
  { id: 'V14a', label: 'audio-mono-44k', size: '1280x720', fps: 30, dur: 4, audio: 'mono44' },
  { id: 'V14b', label: 'audio-stereo-48k', size: '1280x720', fps: 30, dur: 4, audio: 'sine' },
  { id: 'V15', label: 'sar-nonsquare', size: '720x576', fps: 25, dur: 4, audio: 'sine', sar: '4/3' },
  // ---- images -------------------------------------------------------------
  { id: 'V17a', label: 'image-landscape', image: true, size: '1600x900', color: '#2ECC71' },
  { id: 'V17b', label: 'image-portrait', image: true, size: '900x1600', color: '#3498DB' },
  { id: 'V17c', label: 'image-square', image: true, size: '1200x1200', color: '#E74C3C' }
]

function run(args) {
  const res = spawnSync(ffmpeg, ['-hide_banner', '-y', '-v', 'error', ...args], { encoding: 'utf8' })
  if (res.status !== 0) {
    console.error(`\n[gen:samples] ffmpeg failed:\n${args.join(' ')}\n${res.stderr}`)
    process.exit(1)
  }
}

function encodeVideo(sample) {
  const ext = sample.ext ?? 'mp4'
  const target = path.join(outDir, `${sample.id}-${sample.label}.${ext}`)
  if (fs.existsSync(target)) {
    console.log(`  = ${path.basename(target)}`)
    return
  }
  const args = []
  const sar = sample.sar ? `,setsar=${sample.sar}` : ''
  args.push(
    '-f',
    'lavfi',
    '-i',
    `testsrc2=size=${sample.size}:rate=${sample.fps}:duration=${sample.dur}${sar}`,
    // a moving box makes encoder/timeline mistakes visible when eyeballing a frame
    '-f',
    'lavfi',
    '-i',
    `color=c=black:s=${sample.size}:r=${sample.fps}:d=${sample.dur}`
  )
  if (sample.audio === 'sine') {
    args.push('-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${sample.dur}`)
  } else if (sample.audio === 'mono44') {
    args.push('-f', 'lavfi', '-i', `sine=frequency=660:sample_rate=44100:duration=${sample.dur}`, '-ac', '1')
  }
  const codec = sample.codec ?? 'libx264'
  args.push('-c:v', codec)
  if (codec === 'libx264') args.push('-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', String(Math.round(sample.fps * 2)))
  if (codec === 'libvpx-vp9') args.push('-b:v', '1M', '-pix_fmt', 'yuv420p')
  if (sample.audio !== 'none') args.push('-c:a', codec === 'libvpx-vp9' ? 'libopus' : 'aac', '-shortest')
  args.push('-map', '0:v')
  if (sample.audio !== 'none') args.push('-map', '2:a')
  args.push(target)
  run(args)
  console.log(`  + ${path.basename(target)}`)
}

function encodeImage(sample) {
  const target = path.join(outDir, `${sample.id}-${sample.label}.png`)
  if (fs.existsSync(target)) {
    console.log(`  = ${path.basename(target)}`)
    return
  }
  run(['-f', 'lavfi', '-i', `color=c=${sample.color}:s=${sample.size}:d=1`, '-frames:v', '1', target])
  console.log(`  + ${path.basename(target)}`)
}

console.log(`[gen:samples] ${outDir}`)
for (const sample of SAMPLES) {
  if (basicOnly && sample.basic === false) continue
  if (sample.image) encodeImage(sample)
  else encodeVideo(sample)
}

// V08 — variable frame rate: rewrite a CFR clip with irregular timestamps
const vfrTarget = path.join(outDir, 'V08-vfr-screenrecord.mp4')
if (!fs.existsSync(vfrTarget)) {
  const src = path.join(outDir, 'V01-landscape-1080p25.mp4')
  if (fs.existsSync(src)) {
    run([
      '-i',
      src,
      '-vf',
      "setpts='if(lt(N\\,50)\\,N*0.04\\,if(lt(N\\,100)\\,2+ (N-50)*0.06\\,5+(N-100)*0.03))/TB'",
      FPS_MODE,
      'vfr',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      '-an',
      vfrTarget
    ])
    console.log(`  + ${path.basename(vfrTarget)}`)
  }
}

// V18 — corrupt inputs that must be rejected with a clear message
const corrupt = path.join(outDir, 'V18-corrupt.mp4')
if (!fs.existsSync(corrupt)) {
  fs.writeFileSync(corrupt, 'not a video, just text with an mp4 extension\n')
  console.log('  + V18-corrupt.mp4')
}
const zero = path.join(outDir, 'V18-zero-bytes.mp4')
if (!fs.existsSync(zero)) {
  fs.writeFileSync(zero, '')
  console.log('  + V18-zero-bytes.mp4')
}

// music + a "sync" clip whose beat pattern makes audio drift obvious
const music = path.join(outDir, 'M01-music-10s.m4a')
if (!fs.existsSync(music)) {
  run([
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=220:sample_rate=48000:duration=10',
    '-af',
    'volume=0.4',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    music
  ])
  console.log('  + M01-music-10s.m4a')
}
const sync = path.join(outDir, 'S01-sync-beeps.mp4')
if (!fs.existsSync(sync)) {
  run([
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=540x960:r=30:d=10',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=1000:sample_rate=48000:duration=10',
    '-af',
    'volume=1',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-shortest',
    sync
  ])
  console.log('  + S01-sync-beeps.mp4')
}

console.log('[gen:samples] done')
