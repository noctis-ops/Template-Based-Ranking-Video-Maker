import fs from 'node:fs'
import path from 'node:path'

const RESERVED = new Set([
  'CON','PRN','AUX','NUL',
  'COM1','COM2','COM3','COM4','COM5','COM6','COM7','COM8','COM9',
  'LPT1','LPT2','LPT3','LPT4','LPT5','LPT6','LPT7','LPT8','LPT9'
])

/**
 * §23 — Windows-safe file names: strips `<>:"/\|?*` and control characters,
 * keeps Arabic/Unicode letters, trims trailing dots/spaces, avoids reserved
 * device names and caps the length at 120 characters.
 */
export function sanitizeFileName(input: string, fallback = 'video'): string {
  let name = (input ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
  if (!name) name = fallback
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, '')
  if (RESERVED.has(base.toUpperCase())) name = `_${name}`
  if (name.length > 120) name = name.slice(0, 120).trim().replace(/[. ]+$/g, '')
  return name || fallback
}

/** `name.mp4` → `name (2).mp4` when the file already exists. */
export function uniqueFileName(dir: string, fileName: string, ext = '.mp4'): string {
  const safe = sanitizeFileName(fileName, 'video')
  const stem = safe.toLowerCase().endsWith(ext) ? safe.slice(0, -ext.length) : safe
  let candidate = `${stem}${ext}`
  let i = 2
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${stem} (${i})${ext}`
    i++
  }
  return candidate
}

/** `Name` → `Name (copy)` (§23 Duplicate). */
export function copyName(name: string, existing: string[]): string {
  const base = `${name} (copy)`
  if (!existing.includes(base)) return base
  let i = 2
  while (existing.includes(`${name} (copy ${i})`)) i++
  return `${name} (copy ${i})`
}
