import type { Template, TextElement, TextStyle, Rect } from './schema'

export const DEFAULT_TEXT_STYLE: TextStyle = {
  fontFamily: 'Inter',
  fontSize: 64,
  fontWeight: 700,
  color: '#FFFFFF',
  align: 'center',
  verticalAlign: 'middle',
  direction: 'auto',
  lineHeight: 1.15,
  letterSpacing: 0,
  uppercase: false,
  stroke: null,
  shadow: null,
  background: null
}

export function textElement(
  rect: Rect,
  style: Partial<TextStyle> = {},
  extra: Partial<Pick<TextElement, 'enabled' | 'text' | 'autoFit'>> = {}
): TextElement {
  return {
    enabled: extra.enabled ?? true,
    text: extra.text ?? '',
    rect,
    style: { ...DEFAULT_TEXT_STYLE, ...style },
    autoFit: extra.autoFit ?? { enabled: true, minFontSize: 24 }
  }
}

export const FONT_FAMILIES = ['Inter', 'Anton', 'Bebas Neue', 'Cairo'] as const

export const RENDER_PRESETS = ['veryfast', 'fast', 'medium'] as const
export const AUDIO_BITRATES = ['128k', '192k', '256k'] as const
export const FPS_OPTIONS = [24, 25, 30, 60] as const

/** A brand-new, valid template (New Template / starter seed). */
export function createDefaultTemplate(opts: {
  id: string
  name: string
  width?: number
  height?: number
  now?: string
}): Template {
  const { id, name, width = 1080, height = 1920 } = opts
  const now = opts.now ?? new Date().toISOString()
  const cx = (n: number): number => Math.round((n * width) / 1080)
  const cy = (n: number): number => Math.round((n * height) / 1920)
  return {
    schemaVersion: 1,
    id,
    name,
    description: '',
    createdAt: now,
    updatedAt: now,
    canvas: { width, height, fps: 30 },
    background: {
      type: 'gradient',
      color: '#0B0B14',
      gradient: { from: '#0B0B14', to: '#2A1B4D', angle: 180 },
      image: null,
      imageFit: 'cover'
    },
    videoBox: {
      rect: { x: cx(40), y: cy(590), width: cx(1000), height: cy(860) },
      fit: 'fill',
      border: { width: 6, color: '#FFFFFF' }
    },
    elements: {
      mainTitle: textElement(
        { x: cx(40), y: cy(90), width: cx(1000), height: cy(240) },
        {
          fontFamily: 'Anton',
          fontSize: 120,
          fontWeight: 400,
          lineHeight: 1.1,
          letterSpacing: 2,
          uppercase: true,
          stroke: { color: '#000000', width: 6 },
          shadow: { color: '#000000AA', blur: 12, offsetX: 0, offsetY: 6 }
        },
        { text: 'TOP 10 CARS', autoFit: { enabled: true, minFontSize: 48 } }
      ),
      rankNumber: textElement(
        { x: cx(340), y: cy(340), width: cx(400), height: cy(220) },
        {
          fontFamily: 'Anton',
          fontSize: 170,
          fontWeight: 400,
          color: '#FFD60A',
          direction: 'ltr',
          lineHeight: 1,
          stroke: { color: '#000000', width: 8 }
        },
        { autoFit: { enabled: true, minFontSize: 80 } }
      ),
      itemTitle: textElement(
        { x: cx(40), y: cy(1480), width: cx(1000), height: cy(200) },
        {
          fontFamily: 'Inter',
          fontSize: 76,
          fontWeight: 800,
          shadow: { color: '#000000CC', blur: 10, offsetX: 0, offsetY: 4 }
        },
        { autoFit: { enabled: true, minFontSize: 40 } }
      ),
      itemSubtitle: textElement(
        { x: cx(40), y: cy(1690), width: cx(1000), height: cy(120) },
        {
          fontFamily: 'Inter',
          fontSize: 46,
          fontWeight: 400,
          color: '#C9C9E3',
          verticalAlign: 'top',
          lineHeight: 1.25
        },
        { autoFit: { enabled: true, minFontSize: 28 } }
      )
    },
    decorations: [],
    ranking: { direction: 'countdown', startNumber: null, format: '#{n}', numerals: 'latin' },
    slots: { minCount: 1, maxCount: 20, defaultCount: 10, defaultDuration: 5 },
    transition: { type: 'fade', duration: 0.25 },
    audio: {
      keepOriginal: true,
      originalVolume: 1,
      music: { file: null, volume: 0.25, loop: true, fadeOutSec: 1.5 }
    },
    render: { crf: 18, preset: 'medium', audioBitrate: '192k' }
  }
}

/** The starter template (§33.4) — "Top 10 — Neon Dark". */
export function createStarterTemplate(id: string, now?: string): Template {
  const t = createDefaultTemplate({ id, name: 'Top 10 — Neon Dark', now })
  t.description = 'Countdown template with big rank number'
  return t
}
