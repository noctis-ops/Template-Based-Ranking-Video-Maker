import fs from 'node:fs'
import path from 'node:path'

/** Read-modify-write patterns shared by every JSON store. */

export function readJson<T>(file: string): T {
  const raw = fs.readFileSync(file, 'utf8')
  return JSON.parse(raw) as T
}

export function tryReadJson<T>(file: string): { ok: true; data: T } | { ok: false; error: Error } {
  try {
    return { ok: true, data: readJson<T>(file) }
  } catch (err) {
    return { ok: false, error: err as Error }
  }
}

/**
 * §23 — atomic JSON write: temp file → fsync → rename, keeping the previous
 * version as `.bak` so a torn write can never destroy the last good state.
 */
export function writeJsonAtomic(file: string, value: unknown, opts: { backup?: boolean } = {}): void {
  const dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true })
  const tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`)
  const payload = JSON.stringify(value, null, 2)
  const fd = fs.openSync(tmp, 'w')
  try {
    fs.writeFileSync(fd, payload, 'utf8')
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
  if (opts.backup !== false && fs.existsSync(file)) {
    try {
      fs.copyFileSync(file, `${file}.bak`)
    } catch {
      /* a failed backup must not block the new save */
    }
  }
  fs.renameSync(tmp, file)
}

export function listDirs(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
  } catch {
    return []
  }
}

export function statSafe(file: string): fs.Stats | null {
  try {
    return fs.statSync(file)
  } catch {
    return null
  }
}

export function rmSafe(target: string): void {
  try {
    fs.rmSync(target, { recursive: true, force: true })
  } catch {
    /* ignore */
  }
}

/** Copy a directory tree (used for design snapshot assets). */
export function copyDir(src: string, dest: string): void {
  if (!fs.existsSync(src)) return
  fs.mkdirSync(dest, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name)
    const to = path.join(dest, entry.name)
    if (entry.isDirectory()) copyDir(from, to)
    else if (entry.isFile()) fs.copyFileSync(from, to)
  }
}

export function dirSize(dir: string): number {
  let total = 0
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name)
      if (entry.isDirectory()) total += dirSize(p)
      else total += statSafe(p)?.size ?? 0
    }
  } catch {
    /* ignore */
  }
  return total
}
