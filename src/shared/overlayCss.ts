import type { DrawText, DrawOp } from './overlaySpec'

/**
 * Converts the shared overlay ops into absolutely-positioned CSS.
 * The DOM preview and the Skia rasterizer consume the very same `DrawOp`s, so
 * text metrics, baselines, wrapping and RTL order cannot drift apart.
 */
export interface CssBox {
  left: number
  top: number
  width: number
  height: number
}

export function cssColor(color: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color
  if (/^#[0-9a-fA-F]{8}$/.test(color)) {
    const r = color.slice(1, 3)
    const g = color.slice(3, 5)
    const b = color.slice(5, 7)
    const a = color.slice(7, 9)
    return `rgba(${parseInt(r, 16)}, ${parseInt(g, 16)}, ${parseInt(b, 16)}, ${parseInt(a, 16) / 255})`
  }
  return color
}

export function gradientCss(value: string): string | null {
  if (!value.startsWith('linear-gradient')) return null
  return value
}

export interface CssRun {
  text: string
  x: number
  rtl: boolean
}

export interface CssLine {
  baseline: number
  y: number
  fontSize: number
  runs: CssRun[]
}

export interface CssTextOp {
  kind: 'text'
  box: CssBox
  fontFamily: string
  fontWeight: number
  fontSize: number
  color: string
  letterSpacing: number
  lines: CssLine[]
  stroke: { color: string; width: number } | null
  shadow: { color: string; blur: number; offsetX: number; offsetY: number } | null
  background: { color: string; paddingX: number; paddingY: number; radius: number } | null
  textWidth: number
  textHeight: number
  clipped: boolean
}

export function toCssText(op: DrawText): CssTextOp {
  return {
    kind: 'text',
    box: { left: op.x, top: op.y, width: op.width, height: op.height },
    fontFamily: op.fontFamily,
    fontWeight: op.fontWeight,
    fontSize: op.fontSize,
    color: cssColor(op.color),
    letterSpacing: op.letterSpacing,
    lines: op.lines.map((line) => ({
      baseline: line.baseline,
      y: line.y,
      fontSize: line.fontSize,
      runs: line.runs.map((r) => ({ text: r.text, x: r.x, rtl: r.rtl }))
    })),
    stroke: op.stroke ? { ...op.stroke, color: cssColor(op.stroke.color) } : null,
    shadow: op.shadow ? { ...op.shadow, color: cssColor(op.shadow.color) } : null,
    background: op.background ? { ...op.background, color: cssColor(op.background.color) } : null,
    textWidth: op.width,
    textHeight: op.height,
    clipped: op.clipped
  }
}

export function cssBox(op: Extract<DrawOp, { kind: 'box' }>): {
  box: CssBox
  fill: string | null
  stroke: { color: string; width: number } | null
  radius: number
} {
  return {
    box: { left: op.rect.x, top: op.rect.y, width: op.rect.width, height: op.rect.height },
    fill: op.fill ? (gradientCss(op.fill) ? op.fill : cssColor(op.fill)) : null,
    stroke: op.stroke ? { color: cssColor(op.stroke.color), width: op.stroke.width } : null,
    radius: op.radius
  }
}
