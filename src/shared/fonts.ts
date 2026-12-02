/**
 * Bundled OFL fonts. Every file is registered under a *unique family name that
 * embeds its weight* ("Inter 800"). Both text engines (Chromium in the renderer,
 * Skia in the main process) then always pick the exact same face instead of
 * relying on weight synthesis, which is what guarantees Preview/Export parity.
 */
export interface FontFaceSpec {
  family: string
  weight: number
  /** path relative to resources/fonts (bundled) */
  file: string
}

export const BUNDLED_FACES: FontFaceSpec[] = [
  { family: 'Inter', weight: 400, file: 'Inter_400Regular.ttf' },
  { family: 'Inter', weight: 700, file: 'Inter_700Bold.ttf' },
  { family: 'Inter', weight: 800, file: 'Inter_800ExtraBold.ttf' },
  { family: 'Cairo', weight: 400, file: 'Cairo_400Regular.ttf' },
  { family: 'Cairo', weight: 700, file: 'Cairo_700Bold.ttf' },
  { family: 'Anton', weight: 400, file: 'Anton_400Regular.ttf' },
  { family: 'Bebas Neue', weight: 400, file: 'BebasNeue_400Regular.ttf' },
  { family: 'Noto Color Emoji', weight: 400, file: 'NotoColorEmoji.ttf' }
]

/** Families offered in the Template Editor. */
export const SELECTABLE_FAMILIES = ['Inter', 'Anton', 'Bebas Neue', 'Cairo'] as const

export const ARABIC_FALLBACK_FAMILY = 'Cairo'
export const EMOJI_FALLBACK_FAMILY = 'Noto Color Emoji'
export const LATIN_FALLBACK_FAMILY = 'Inter'

export function faceFamily(family: string, weight: number): string {
  return `${family} ${weight}`
}

/**
 * Resolve the concrete face for a (family, weight) pair.
 * Bundled families have fixed faces per weight → nearest weight wins.
 * Imported families (single file) are used as-is with a synthesized weight.
 */
export function resolveFace(
  family: string,
  weight: number,
  faces: FontFaceSpec[] = BUNDLED_FACES
): { family: string; weight: number; bundled: boolean } {
  const candidates = faces.filter((f) => f.family === family)
  if (!candidates.length) return { family, weight, bundled: false }
  let best = candidates[0]
  let bestDelta = Math.abs(best.weight - weight)
  for (const c of candidates) {
    const delta = Math.abs(c.weight - weight)
    if (delta < bestDelta) {
      best = c
      bestDelta = delta
    }
  }
  return { family: best.family, weight: best.weight, bundled: true }
}

/**
 * CSS font-family stack: the requested face first, then an Arabic-capable font,
 * then the emoji font and a last-resort family (§17.6 — no tofu).
 */
export function fontStack(family: string, weight: number, faces: FontFaceSpec[] = BUNDLED_FACES): string {
  const face = resolveFace(family, weight, faces)
  const arabic =
    face.family === ARABIC_FALLBACK_FAMILY ? null : resolveFace(ARABIC_FALLBACK_FAMILY, weight, faces)
  const stack = [face.bundled ? quote(faceFamily(face.family, face.weight)) : quote(face.family)]
  if (arabic) stack.push(quote(faceFamily(arabic.family, arabic.weight)))
  stack.push(quote(faceFamily(EMOJI_FALLBACK_FAMILY, 400)))
  stack.push('sans-serif')
  return stack.join(', ')
}

export function fontCss(
  family: string,
  weight: number,
  fontSize: number,
  faces: FontFaceSpec[] = BUNDLED_FACES
): string {
  const face = resolveFace(family, weight, faces)
  const cssWeight = face.bundled ? '' : `${face.weight} `
  return `${cssWeight}${fontSize}px ${fontStack(family, weight, faces)}`
}

function quote(s: string): string {
  return `"${s}"`
}
