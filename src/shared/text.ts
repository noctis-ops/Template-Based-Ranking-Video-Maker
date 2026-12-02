/**
 * Minimal, dependency-free bidi handling (§17.3).
 * The renderer puts logical text inside `dir="auto"` blocks (Chromium shapes it),
 * while the rasterizer splits the logical string into bidi runs (UAX#9 rules
 * W2–W7 + L1 via explicit direction) and draws each run right-to-left/left-to-right.
 * Both paths therefore compose the *same* visual order from the *same* input.
 */
const RTL_RANGES: [number, number][] = [
  [0x0590, 0x05ff], // Hebrew
  [0x0600, 0x07bf], // Arabic / Syriac / Thaana
  [0x0750, 0x077f],
  [0x08a0, 0x08ff],
  [0xfb1d, 0xfb4f], // Hebrew presentation
  [0xfb50, 0xfdff], // Arabic presentation A
  [0xfe70, 0xfeff] // Arabic presentation B
]
const AL = '\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed'

export type Direction = 'auto' | 'ltr' | 'rtl'

function isRtlChar(cp: number): boolean {
  return RTL_RANGES.some(([a, b]) => cp >= a && cp <= b)
}
function isStrongLtrChar(cp: number): boolean {
  return (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || cp > 0x00bf
}
function isNeutral(cp: number): boolean {
  const ch = String.fromCodePoint(cp)
  return /[\s!-\/:-@\[-`{-~\u200b-\u200f\u2028-\u202e\u2066-\u2069]/.test(ch)
}

/** First strong character decides the paragraph level (UAX#9 P2/P3). */
export function detectDirectionRtl(text: string): boolean {
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0
    if (isRtlChar(cp) && !isNeutral(cp)) return true
    if (isStrongLtrChar(cp) && !isNeutral(cp)) return false
  }
  return false
}

export function paragraphRtl(text: string, direction: Direction): boolean {
  if (direction === 'rtl') return true
  if (direction === 'ltr') return false
  return detectDirectionRtl(text)
}

export interface BidiRun {
  text: string
  rtl: boolean
  /** true when the run starts on a word boundary (word separators are attached) */
  wordStart: boolean
}

type Cls = 'L' | 'R' | 'N'
function classify(cp: number): Cls {
  if (isRtlChar(cp)) return 'R'
  // European / Arabic-Indic digits are EN → treated with the surrounding level
  if (cp >= 0x30 && cp <= 0x39) return 'N'
  if (cp >= 0x0660 && cp <= 0x0669) return 'N'
  if (cp >= 0x06f0 && cp <= 0x06f9) return 'N'
  if (cp < 0x20) return 'N'
  if (isNeutral(cp)) return 'N'
  return 'L'
}

/**
 * Split a *single line* into visual runs.
 * Consecutive Arabic (R) and digit (N) characters stay in one run; Latin (L) runs
 * are emitted separately and placed in text order when the paragraph is RTL —
 * which yields the correct visual order for "أفضل 10 Games".
 */
export function bidiRuns(line: string, paragraphIsRtl: boolean): BidiRun[] {
  if (!line) return []
  const chars = Array.from(line)
  const classes = chars.map((ch) => classify(ch.codePointAt(0) ?? 0))
  const runs: { text: string; rtl: boolean }[] = []
  for (let i = 0; i < chars.length; i++) {
    const c = classes[i]
    const rtl = c === 'R' || (c === 'N' && paragraphIsRtl)
    const last = runs[runs.length - 1]
    if (last && last.rtl === rtl) {
      last.text += chars[i]
    } else {
      runs.push({ text: chars[i], rtl })
    }
  }
  // Re-attach trailing spaces to the following run so word spacing stays natural.
  for (let i = 0; i < runs.length - 1; i++) {
    const m = /(\s+)$/.exec(runs[i].text)
    if (m) {
      runs[i].text = runs[i].text.slice(0, -m[1].length)
      runs[i + 1].text = m[1] + runs[i + 1].text
    }
  }
  return runs
    .filter((r) => r.text.length > 0)
    .map((r) => ({ text: r.text, rtl: r.rtl, wordStart: true }))
}

/** Split text into logical lines; keeps explicit line breaks only (`\n` and a literal `\\n`). */
export function splitLines(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\\n/g, '\n')
    .split('\n')
}

/** §17.7: letter-spacing must be ignored inside Arabic text (it breaks joining). */
export function hasArabic(text: string): boolean {
  return Array.from(text).some((ch) => {
    const cp = ch.codePointAt(0) ?? 0
    return (
      (cp >= 0x0600 && cp <= 0x06ff) ||
      (cp >= 0x0750 && cp <= 0x077f) ||
      (cp >= 0xfb50 && cp <= 0xfdff) ||
      (cp >= 0xfe70 && cp <= 0xfeff)
    )
  })
}

/** §17.7: uppercase must not be applied to Arabic. Applies only to cased letters. */
export function applyUppercase(text: string, uppercase: boolean): string {
  if (!uppercase) return text
  return text.replace(/\p{Ll}+/gu, (m) => (/[\u0600-\u06ff]/.test(m) ? m : m.toUpperCase()))
}

/** Letters that must not be split by a stroke (Arabic joining context). */
export const ARABIC_LETTER_RE = new RegExp(`[\\u0600-\\u06ff${AL}]`)
