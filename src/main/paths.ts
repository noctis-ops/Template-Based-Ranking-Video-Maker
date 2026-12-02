import fs from 'node:fs'
import path from 'node:path'

export interface AppPaths {
  dataDir: string
  templatesDir: string
  videosDir: string
  cacheDir: string
  mediaCacheDir: string
  tempDir: string
  logsDir: string
  fontsDir: string
  resourcesDir: string
  binDir: string
  starterDir: string
  settingsFile: string
  appLog: string
}

/**
 * §23 — all user data lives under one writable root so the installer and the
 * portable build behave identically.
 */
export function resolveAppPaths(opts: {
  userData: string
  resourcesDir: string
  isPackaged: boolean
}): AppPaths {
  const dataDir = path.join(opts.userData, 'RankingVideoMaker')
  const resourcesDir = opts.resourcesDir
  const binDir = path.join(resourcesDir, 'bin')
  return {
    dataDir,
    templatesDir: path.join(dataDir, 'templates'),
    videosDir: path.join(dataDir, 'videos'),
    cacheDir: path.join(dataDir, 'cache'),
    mediaCacheDir: path.join(dataDir, 'cache', 'media'),
    tempDir: path.join(dataDir, 'temp'),
    logsDir: path.join(dataDir, 'logs'),
    fontsDir: path.join(resourcesDir, 'fonts'),
    resourcesDir,
    binDir,
    starterDir: path.join(resourcesDir, 'starter'),
    settingsFile: path.join(dataDir, 'settings.json'),
    appLog: path.join(dataDir, 'logs', 'app.log')
  }
}

export function ensureDirs(paths: AppPaths): void {
  for (const dir of [
    paths.dataDir,
    paths.templatesDir,
    paths.videosDir,
    paths.cacheDir,
    paths.mediaCacheDir,
    paths.tempDir,
    paths.logsDir
  ]) {
    fs.mkdirSync(dir, { recursive: true })
  }
}

/** Verifies the data dir is writable before the UI opens (§24.2). */
export function isWritable(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true })
    const probe = path.join(dir, `.write-test-${process.pid}`)
    fs.writeFileSync(probe, 'ok')
    fs.rmSync(probe, { force: true })
    return true
  } catch {
    return false
  }
}

export function defaultOutputDir(): string {
  const home = process.env.USERPROFILE ?? process.env.HOME ?? process.cwd()
  return path.join(home, 'Videos', 'RankingVideoMaker')
}
