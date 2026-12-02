import { describe, it, expect } from 'vitest'
import { hasArabic, detectDirectionRtl, splitLines, bidiRuns, applyUppercase, paragraphRtl } from '@shared/text'

describe('text & bidi (§9.5)', () => {
  it('detects Arabic script', () => {
    expect(hasArabic('أفضل 10 ألعاب')).toBe(true)
    expect(hasArabic('Top 10 Games')).toBe(false)
    expect(hasArabic('Top 10 سيارات 🚗')).toBe(true)
    expect(hasArabic('١٠ ٢٠')).toBe(true) // Arabic-Indic digits are Arabic script
  })

  it('mixed text is treated as RTL when Arabic leads', () => {
    expect(detectDirectionRtl('أفضل 10 Games')).toBe(true)
    expect(detectDirectionRtl('المركز الأول')).toBe(true)
    expect(detectDirectionRtl('Top 10 Games')).toBe(false)
    expect(detectDirectionRtl('')).toBe(false)
  })

  it('paragraphRtl honours an explicit direction', () => {
    expect(paragraphRtl('أفضل 10 Games', 'auto')).toBe(true)
    expect(paragraphRtl('Top 10 Games', 'rtl')).toBe(true)
    expect(paragraphRtl('أفضل 10 Games', 'ltr')).toBe(false)
    expect(paragraphRtl('Top 10 Games', 'auto')).toBe(false)
  })

  it('splits on explicit newlines and keeps empty lines', () => {
    expect(splitLines('a\nb')).toEqual(['a', 'b'])
    expect(splitLines('a\\nb')).toEqual(['a', 'b'])
    expect(splitLines('a\n\nb')).toEqual(['a', '', 'b'])
    expect(splitLines('')).toEqual([''])
  })

  it('bidi runs split mixed text into directional segments', () => {
    const runs = bidiRuns('أفضل 10 Games', true)
    expect(runs.length).toBeGreaterThan(1)
    expect(runs.some((r) => r.rtl)).toBe(true)
    expect(runs.some((r) => !r.rtl)).toBe(true)
    // the concatenation is loss-free
    expect(runs.map((r) => r.text).join('')).toBe('أفضل 10 Games')
  })

  it('uppercase is a no-op for Arabic', () => {
    expect(applyUppercase('top 10', true)).toBe('TOP 10')
    expect(applyUppercase('أفضل 10 ألعاب', true)).toBe('أفضل 10 ألعاب')
    expect(applyUppercase('Top 10', false)).toBe('Top 10')
  })
})
