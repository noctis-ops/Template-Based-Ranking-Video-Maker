#!/usr/bin/env node
/**
 * One-shot environment check: `npm run doctor`
 *
 * Verifies everything the app needs to build and run, in the order a failure
 * would hurt: Node version → dependencies installed → Electron binary → FFmpeg →
 * fonts → data dir → build output. Prints a fix for anything that is missing.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const exe = process.platform === 'win32' ? '.exe' : ''
const rows = []

const ok = (name, detail = '') => rows.push({ status: 'OK', name, detail })
const bad = (name, detail, fix) => rows.push({ status: 'FAIL', name, detail, fix })
const warn = (name, detail, fix) => rows.push({ status: 'WARN', name, detail, fix })

/* ------------------------------- runtime -------------------------------- */
const major = Number(process.versions.node.split('.')[0])
if (major >= 20) ok('Node.js', `v${process.versions.node}`)
else bad('Node.js', `v${process.versions.node} is too old`, 'Install Node.js 20 or newer (https://nodejs.org)')

/* ------------------------------ dependencies ---------------------------- */
const modules = ['electron', 'electron-vite', 'react', 'zod', 'zustand', '@napi-rs/canvas']
const missingModules = modules.filter((m) => !fs.existsSync(path.join(root, 'node_modules', m)))
if (missingModules.length === 0) ok('npm dependencies', `${modules.length} checked`)
else
  bad(
    'npm dependencies',
    `missing: ${missingModules.join(', ')}`,
    'Run:  npm install'
  )

/* -------------------------------- Electron ------------------------------ */
const electronDir = path.join(root, 'node_modules', 'electron')
let electronStatus = 'missing'
let electronDetail = ''
if (fs.existsSync(electronDir)) {
  const pathFile = path.join(electronDir, 'path.txt')
  if (fs.existsSync(pathFile)) {
    const rel = fs.readFileSync(pathFile, 'utf8').trim()
    const abs = path.join(electronDir, 'dist', rel)
    if (rel && fs.existsSync(abs)) {
      electronStatus = 'ok'
      electronDetail = abs
    } else {
      electronDetail = 'path.txt exists but the binary is not on disk'
    }
  } else {
    electronDetail = 'install script did not run (no path.txt)'
  }
}
if (electronStatus === 'ok') ok('Electron binary', electronDetail)
else bad('Electron binary', electronDetail, 'npm run dev  (it downloads the binary automatically), or  node scripts/ensure-electron.mjs')

/* --------------------------------- FFmpeg ------------------------------- */
const ffmpeg = path.join(root, 'resources', 'bin', `ffmpeg${exe}`)
const ffprobe = path.join(root, 'resources', 'bin', `ffprobe${exe}`)
if (fs.existsSync(ffmpeg) && fs.existsSync(ffprobe)) {
  const run = spawnSync(ffmpeg, ['-version'], { encoding: 'utf8', timeout: 20_000 })
  const line = (run.stdout ?? '').split('\n')[0].trim()
  if (run.status === 0 && /ffmpeg version/i.test(line)) ok('FFmpeg', line)
  else bad('FFmpeg', 'ffmpeg.exe could not be executed', 'npm run setup:ffmpeg')
} else {
  bad('FFmpeg', 'resources/bin/ffmpeg(.exe) or ffprobe(.exe) is missing', 'npm run setup:ffmpeg')
}

/* --------------------------------- fonts -------------------------------- */
const fontsDir = path.join(root, 'resources', 'fonts')
const fonts = fs.existsSync(fontsDir) ? fs.readdirSync(fontsDir).filter((f) => f.toLowerCase().endsWith('.ttf')) : []
const required = ['Inter_400Regular.ttf', 'Cairo_400Regular.ttf', 'Cairo_700Bold.ttf', 'Anton_400Regular.ttf']
const missingFonts = required.filter((f) => !fonts.includes(f))
if (missingFonts.length === 0) ok('Bundled fonts', `${fonts.length} TTF files`)
else bad('Bundled fonts', `missing: ${missingFonts.join(', ')}`, 'npm run setup:fonts')

/* ------------------------------- starter -------------------------------- */
const starter = path.join(root, 'resources', 'starter', 'top10-neon', 'template.json')
if (fs.existsSync(starter)) ok('Starter template', 'resources/starter/top10-neon')
else warn('Starter template', 'missing', 'Re-install the repository (the app still runs, without a starter template)')

/* ------------------------------ build output ---------------------------- */
if (fs.existsSync(path.join(root, 'out', 'main', 'index.js'))) ok('Build output', 'out/ (npm run build ran)')
else warn('Build output', 'out/ is empty', 'Not required for `npm run dev`; run  npm run build  for a production build')

/* -------------------------------- data dir ------------------------------ */
try {
  const probe = path.join(os.tmpdir(), `rvm-doctor-${Date.now()}`)
  fs.mkdirSync(probe, { recursive: true })
  fs.writeFileSync(path.join(probe, 'probe.txt'), 'ok')
  fs.rmSync(probe, { recursive: true, force: true })
  const appData = process.env.APPDATA ?? path.join(os.homedir(), '.config')
  ok('Temp folder writable', path.resolve(probe, '..'))
  ok('User data root', path.join(appData, 'RankingVideoMaker'))
} catch (err) {
  bad('Temp folder', String(err), 'Free some space or fix permissions on the temp folder')
}

/* -------------------------------- report -------------------------------- */
const pad = (s, n) => s.padEnd(n)
const width = Math.max(...rows.map((r) => r.name.length))
console.log(`\nRanking Video Maker — environment check\n${'─'.repeat(width + 12)}`)
for (const row of rows) {
  const badge = row.status === 'OK' ? 'OK  ' : row.status === 'WARN' ? 'WARN' : 'FAIL'
  console.log(`${badge}  ${pad(row.name, width)}  ${row.detail}`)
}
const fixes = rows.filter((r) => r.fix)
if (fixes.length) {
  console.log('\nWhat to do:')
  for (const row of fixes) console.log(`  • ${row.name}: ${row.fix}`)
}
const failed = rows.filter((r) => r.status === 'FAIL')
console.log(`\n${failed.length === 0 ? 'Everything needed to run the app is in place.' : `${failed.length} problem(s) above must be fixed first.`}\n`)
process.exit(failed.length === 0 ? 0 : 1)
