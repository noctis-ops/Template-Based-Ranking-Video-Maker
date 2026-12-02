#!/usr/bin/env node
/**
 * Makes sure the Electron *binary* is actually on disk before the app is started.
 *
 * `npm install` runs Electron's own install script, which downloads the runtime
 * into `node_modules/electron/dist` and writes `node_modules/electron/path.txt`.
 * That step is skipped silently when npm runs with `--ignore-scripts`
 * (corporate proxies, some CI images, `npm config set ignore-scripts true`), when
 * the download failed, or when `node_modules` was copied to another machine /
 * another drive without the post-install download.
 *
 * electron-vite then fails with the very unhelpful `Error: Electron uninstall`.
 * This script detects that state, downloads the binary, and re-checks it — so
 * `npm run dev` either starts the app or prints an actionable error.
 *
 * Usage: node scripts/ensure-electron.mjs [--quiet]
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const quiet = process.argv.includes('--quiet')
const log = (msg) => {
  if (!quiet) console.log(`[ensure-electron] ${msg}`)
}
const fail = (msg) => {
  console.error(`\n[ensure-electron] ${msg}\n`)
  process.exit(1)
}

const electronDir = path.join(root, 'node_modules', 'electron')
const pathFile = path.join(electronDir, 'path.txt')

if (!fs.existsSync(electronDir)) {
  fail(
    'node_modules/electron is missing.\n' +
      '  Run:  npm install\n' +
      '  (if npm is configured with ignore-scripts, also run:  npm rebuild electron)'
  )
}

const require = createRequire(path.join(electronDir, 'package.json'))
const version = JSON.parse(fs.readFileSync(path.join(electronDir, 'package.json'), 'utf8')).version

/** Same logic as node_modules/electron/index.js, but tolerant instead of throwing. */
function findBinary() {
  if (!fs.existsSync(pathFile)) return null
  const rel = fs.readFileSync(pathFile, 'utf8').trim()
  if (!rel) return null
  const abs = path.join(electronDir, 'dist', rel)
  return fs.existsSync(abs) ? abs : null
}

if (findBinary()) {
  log(`Electron ${version} is installed`)
  process.exit(0)
}

log(`Electron ${version} binary is missing (install script did not run) — downloading it now…`)

/**
 * Ask Electron's own installer to fetch the binary. We call it directly instead of
 * `npm rebuild electron` so no npm config (ignore-scripts, offline mode, registry
 * overrides) can skip it again.
 */
const installer = path.join(electronDir, 'install.js')
if (!fs.existsSync(installer)) {
  fail(
    `node_modules/electron/install.js is missing, so the binary cannot be fetched.\n` +
      `  Run:  npm install\n`
  )
}

const result = spawnSync(process.execPath, [installer], {
  cwd: electronDir,
  stdio: quiet ? 'ignore' : 'inherit',
  env: process.env,
  timeout: 15 * 60 * 1000
})

if (result.error) {
  fail(`could not run the Electron installer: ${result.error.message}`)
}

const binary = findBinary()
if (!binary) {
  fail(
    [
      `Electron ${version} could not be downloaded.`,
      '',
      'Common causes and fixes:',
      '  • No internet / proxy blocks github.com and objects.githubusercontent.com',
      '      → set the proxy for the download:  set HTTPS_PROXY=http://user:pass@host:port',
      '  • Corporate TLS interception (self-signed root)',
      '      → set NODE_EXTRA_CA_CERTS=C:\\path\\to\\corp-root.pem',
      '      → or temporarily:  set NODE_TLS_REJECT_UNAUTHORIZED=0   (then unset it again)',
      '  • A mirror is required',
      '      → set ELECTRON_MIRROR=https://your-mirror.example.com/electron/',
      '  • npm runs with ignore-scripts',
      '      → npm config set ignore-scripts false',
      '',
      'Then run:  npm run dev   (this check runs again automatically)'
    ].join('\n')
  )
}

log(`Electron ${version} binary ready: ${binary}`)
