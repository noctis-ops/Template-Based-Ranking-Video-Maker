#!/usr/bin/env node
/**
 * Provision FFmpeg into resources/bin.
 *
 *  - Windows  : downloads the pinned GPL build from scripts/ffmpeg.lock.json,
 *               verifies its SHA256 (recorded by `--pin`) and extracts
 *               ffmpeg.exe / ffprobe.exe.
 *  - Linux/mac: copies the static binaries from the npm installer packages
 *               (@ffmpeg-installer/ffmpeg, @ffprobe-installer/ffprobe).
 *
 * Flags: --pin   record the SHA256 of the downloaded Windows archive in the lock file
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const binDir = path.join(root, 'resources', 'bin')
const lockFile = path.join(root, 'scripts', 'ffmpeg.lock.json')
const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'))
const pin = process.argv.includes('--pin')

fs.mkdirSync(binDir, { recursive: true })

function exists(p) {
  return fs.existsSync(p) && fs.statSync(p).size > 0
}

function done(name) {
  console.log(`[setup:ffmpeg] ${name} already present in resources/bin`)
}

async function sha256(file) {
  const hash = crypto.createHash('sha256')
  await new Promise((resolve, reject) => {
    fs.createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', resolve)
      .on('error', reject)
  })
  return hash.digest('hex')
}

async function fetchTo(url, dest) {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) throw new Error(`download failed: ${res.status} ${res.statusText}`)
  const buf = Buffer.from(await res.arrayBuffer())
  fs.writeFileSync(dest, buf)
}

async function setupWindows() {
  const ffmpeg = path.join(binDir, 'ffmpeg.exe')
  const ffprobe = path.join(binDir, 'ffprobe.exe')
  if (exists(ffmpeg) && exists(ffprobe)) return done('ffmpeg.exe')
  const cfg = lock.windows
  const archive = path.join(binDir, '.ffmpeg-download.zip')
  console.log(`[setup:ffmpeg] downloading ${cfg.url}`)
  await fetchTo(cfg.url, archive)
  const digest = await sha256(archive)
  if (pin || !cfg.sha256) {
    cfg.sha256 = digest
    fs.writeFileSync(lockFile, JSON.stringify(lock, null, 2) + '\n')
    console.log(`[setup:ffmpeg] recorded sha256 ${digest}`)
  } else if (digest !== cfg.sha256) {
    fs.rmSync(archive, { force: true })
    throw new Error(`sha256 mismatch: expected ${cfg.sha256}, got ${digest}`)
  }
  const res = spawnSync('tar', ['-xf', archive, '-C', binDir], { stdio: 'inherit' })
  if (res.status !== 0) {
    // `tar` on Windows 10+ understands zip; on CI images unzip is used as a fallback
    const res2 = spawnSync('unzip', ['-o', '-q', archive, '-d', binDir], { stdio: 'inherit' })
    if (res2.status !== 0) throw new Error('could not extract the FFmpeg archive (need tar or unzip)')
  }
  fs.rmSync(archive, { force: true })
  // the archive contains <name>/bin/ffmpeg.exe
  const entries = fs.readdirSync(binDir, { withFileTypes: true }).filter((e) => e.isDirectory())
  for (const dir of entries) {
    for (const exe of ['ffmpeg.exe', 'ffprobe.exe']) {
      const from = path.join(binDir, dir.name, 'bin', exe)
      if (fs.existsSync(from)) fs.renameSync(from, path.join(binDir, exe))
    }
    fs.rmSync(path.join(binDir, dir.name), { recursive: true, force: true })
  }
  console.log('[setup:ffmpeg] ffmpeg.exe + ffprobe.exe ready')
}

function setupFromNpm() {
  const ffmpeg = path.join(binDir, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
  const ffprobe = path.join(binDir, process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe')
  if (exists(ffmpeg) && exists(ffprobe)) return done(path.basename(ffmpeg))
  let ffmpegPath
  let ffprobePath
  try {
    ffmpegPath = require('@ffmpeg-installer/ffmpeg').path
    ffprobePath = require('@ffprobe-installer/ffprobe').path
  } catch (err) {
    throw new Error(
      `FFmpeg development binaries are unavailable (${err.message}). ` +
        'Install them with `npm install -D @ffmpeg-installer/ffmpeg @ffprobe-installer/ffprobe`.'
    )
  }
  fs.copyFileSync(ffmpegPath, ffmpeg)
  fs.copyFileSync(ffprobePath, ffprobe)
  fs.chmodSync(ffmpeg, 0o755)
  fs.chmodSync(ffprobe, 0o755)
  console.log('[setup:ffmpeg] copied development binaries into resources/bin')
}

function verify() {
  const ffmpeg = path.join(binDir, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
  const res = spawnSync(ffmpeg, ['-version'], { encoding: 'utf8' })
  if (res.status !== 0) throw new Error('ffmpeg -version failed')
  const first = (res.stdout || '').split('\n')[0]
  console.log(`[setup:ffmpeg] ${first}`)
}

try {
  if (process.env.RVM_FFMPEG_FROM_NPM === '1' || process.platform !== 'win32') setupFromNpm()
  else await setupWindows()
  verify()
} catch (err) {
  console.error(`[setup:ffmpeg] ${err.message}`)
  process.exit(1)
}
