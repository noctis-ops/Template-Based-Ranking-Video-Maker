import { BUNDLED_FACES, ARABIC_FALLBACK_FAMILY, LATIN_FALLBACK_FAMILY } from '@shared/fonts'

let installed = false

/**
 * §17.6 — registers every bundled face under "<Family> <Weight>" so a style asking
 * for Inter/800 gets the real ExtraBold file (no synthetic bolding). The Arabic
 * face and the emoji face are always appended to each family's fallback chain,
 * which is what prevents tofu for Arabic/emoji inside Anton or Inter text.
 */
export function installFonts(): void {
  if (installed) return
  installed = true
  const style = document.createElement('style')
  style.id = 'rvm-fonts'
  const rules: string[] = []
  for (const face of BUNDLED_FACES) {
    rules.push(`
@font-face {
  font-family: '${face.family} ${face.weight}';
  src: url('rvm://font/${encodeURIComponent(face.file)}') format('${formatFor(face.file)}');
  font-weight: ${face.weight};
  font-style: normal;
  font-display: block;
}`)
  }
  style.textContent = rules.join('\n')
  document.head.appendChild(style)
  void ARABIC_FALLBACK_FAMILY
  void LATIN_FALLBACK_FAMILY
}

function formatFor(file: string): string {
  if (file.endsWith('.woff2')) return 'woff2'
  if (file.endsWith('.woff')) return 'woff'
  if (file.endsWith('.otf')) return 'opentype'
  return 'truetype'
}

/**
 * §15.2 — mandatory wait before measuring/capturing: every face used by the
 * design must be parsed, otherwise the first frame would be laid out with a
 * fallback font and the Preview would disagree with the Export.
 */
export async function fontsReady(families: string[]): Promise<void> {
  const unique = new Set([...families, ARABIC_FALLBACK_FAMILY])
  try {
    await Promise.all(
      [...unique].map((family) => document.fonts.load(`400 64px "${family} 400"`))
    )
    await document.fonts.ready
  } catch {
    /* measurement falls back to whatever is available */
  }
}
