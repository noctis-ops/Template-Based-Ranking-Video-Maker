import { describe, it, expect } from 'vitest'
import { rankNumber, formatRank, rankText, toArabicIndic } from '@shared/ranking'
import type { RankingConfig } from '@shared/schema'

const base: RankingConfig = {
  direction: 'countdown',
  startNumber: null,
  format: '#{n}',
  numerals: 'latin'
}

const numbers = (count: number, cfg: RankingConfig): number[] =>
  Array.from({ length: count }, (_, i) => rankNumber(i, count, cfg))

describe('ranking (§11)', () => {
  it('countdown assigns N → 1', () => {
    expect(numbers(10, base)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1])
  })

  it('ascending assigns 1 → N', () => {
    expect(numbers(4, { ...base, direction: 'ascending' })).toEqual([1, 2, 3, 4])
  })

  it('start number replaces the first value (§11: countdown = (start ?? N) - index)', () => {
    expect(numbers(3, { ...base, startNumber: 20 })).toEqual([20, 19, 18])
    expect(numbers(3, { ...base, direction: 'ascending', startNumber: 5 })).toEqual([5, 6, 7])
    // AC-R1: ascending with startNumber=5 over 10 items → 5..14
    expect(numbers(10, { ...base, direction: 'ascending', startNumber: 5 })).toEqual([
      5, 6, 7, 8, 9, 10, 11, 12, 13, 14
    ])
    expect(formatRank(-3, base)).toBe('#-3')
  })

  it('format placeholders: {n} and {nn}, including the literal fallback', () => {
    expect(formatRank(7, base)).toBe('#7')
    expect(formatRank(7, { ...base, format: '#{nn}' })).toBe('#07')
    expect(formatRank(100, { ...base, format: '#{nn}' })).toBe('#100')
    expect(formatRank(1, { ...base, format: 'المركز {n}' })).toBe('المركز 1')
    expect(formatRank(2, { ...base, format: 'a\\nb' })).toBe('a\nb')
  })

  it('converts numerals to Arabic-Indic when asked', () => {
    expect(toArabicIndic(1234567890)).toBe('١٢٣٤٥٦٧٨٩٠')
    expect(formatRank(10, { ...base, numerals: 'arabic-indic' })).toBe('#١٠')
    expect(formatRank(1, { ...base, numerals: 'arabic-indic', format: 'المركز {nn}' })).toBe('المركز ٠١')
  })

  it('rankText lets a per-slot label override the generated number', () => {
    const slot = { rankLabel: 'المستوى الأول' } as never
    const slotEmpty = { rankLabel: '   ' } as never
    const slotNull = { rankLabel: null } as never
    expect(rankText(slot, 0, 10, { ...base, format: 'المركز {n}' })).toBe('المستوى الأول')
    expect(rankText(slotEmpty, 1, 10, { ...base, format: 'المركز {n}', numerals: 'arabic-indic' })).toBe('المركز ٩')
    expect(rankText(slotNull, 9, 10, base)).toBe('#1')
  })
})
