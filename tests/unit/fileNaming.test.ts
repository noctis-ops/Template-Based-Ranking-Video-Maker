import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { describe, it, expect, beforeAll } from 'vitest'
import { sanitizeFileName, uniqueFileName, copyName } from '@main/render/fileNaming'

describe('file naming (§23)', () => {
  let dir = ''
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rvm-names-'))
  })

  it('strips characters Windows cannot store', () => {
    expect(sanitizeFileName('a<b>c:d"e/f\\g|h?i*j')).toBe('a b c d e f g h i j')
    expect(sanitizeFileName('name\u0000with\u001fcontrol')).toBe('name with control')
  })

  it('keeps Arabic and emoji names intact', () => {
    expect(sanitizeFileName('أفضل 10 ألعاب')).toBe('أفضل 10 ألعاب')
    expect(sanitizeFileName('Top 10 سيارات 🚗')).toBe('Top 10 سيارات 🚗')
  })

  it('trims trailing dots and spaces', () => {
    expect(sanitizeFileName('video...')).toBe('video')
    expect(sanitizeFileName('  spaced  ')).toBe('spaced')
    expect(sanitizeFileName('name.  ')).toBe('name')
  })

  it('escapes reserved device names', () => {
    expect(sanitizeFileName('CON')).toBe('_CON')
    expect(sanitizeFileName('nul')).toBe('_nul')
    expect(sanitizeFileName('LPT1')).toBe('_LPT1')
    expect(sanitizeFileName('console')).toBe('console')
  })

  it('falls back for empty input and caps the length', () => {
    expect(sanitizeFileName('')).toBe('video')
    expect(sanitizeFileName('///')).toBe('video')
    expect(sanitizeFileName('x'.repeat(400)).length).toBe(120)
  })

  it('never produces a name ending in an extension it would duplicate', () => {
    const unique = uniqueFileName(dir, 'clip.mp4')
    expect(unique).toBe('clip.mp4')
    fs.writeFileSync(path.join(dir, unique), 'x')
    expect(uniqueFileName(dir, 'clip.mp4')).toBe('clip (2).mp4')
    fs.writeFileSync(path.join(dir, 'clip (2).mp4'), 'x')
    expect(uniqueFileName(dir, 'clip.mp4')).toBe('clip (3).mp4')
  })

  it('duplicate naming appends (copy)', () => {
    expect(copyName('Top 10', ['Top 10'])).toBe('Top 10 (copy)')
    expect(copyName('Top 10', ['Top 10', 'Top 10 (copy)'])).toBe('Top 10 (copy 2)')
    expect(copyName('أفضل 10', [])).toBe('أفضل 10 (copy)')
  })
})
