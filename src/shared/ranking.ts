import type { RankingConfig, Slot } from './schema'

const ARABIC_INDIC = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩']

export function toArabicIndic(value: number | string): string {
  return String(value)
    .split('')
    .map((c) => (/[0-9]/.test(c) ? ARABIC_INDIC[Number(c)] : c))
    .join('')
}

/** FR-R: the numbering is derived from order + ranking config, never stored. */
export function rankNumber(index: number, count: number, ranking: RankingConfig): number {
  const start = ranking.startNumber
  return ranking.direction === 'countdown'
    ? start !== null
      ? start - index
      : count - index
    : start !== null
      ? start + index
      : 1 + index
}

export function formatRank(n: number, ranking: RankingConfig): string {
  const sign = n < 0 ? '-' : ''
  const digits = String(Math.abs(n))
  const convert: (v: string) => string =
    ranking.numerals === 'arabic-indic' ? (v) => toArabicIndic(v) : (v) => v
  // pad in Latin digits first, so `{nn}` → 01 → ٠١ (never 0١)
  const literal = convert(`${sign}${digits}`)
  const padded = convert(`${sign}${digits.padStart(2, '0')}`)
  return ranking.format
    .replace(/\{nn\}/g, padded)
    .replace(/\{n\}/g, literal)
    .replace(/\\n/g, '\n')
}

/** Final text shown for a slot's rank: `rankLabel` overrides the computed number. */
export function rankText(slot: Slot, index: number, count: number, ranking: RankingConfig): string {
  if (slot.rankLabel !== null && slot.rankLabel.trim() !== '') return slot.rankLabel
  return formatRank(rankNumber(index, count, ranking), ranking)
}
