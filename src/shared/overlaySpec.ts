import type { Template, Rect, TextStyle, TextElement, ElementKey, Background } from './schema'
import { fontCss } from './fonts'
import {
  applyUppercase,
  bidiRuns,
  hasArabic,
  paragraphRtl,
  splitLines,
  type BidiRun
} from './text'

/* ------------------------------ measurement ------------------------------ */

export interface MeasureCtx {
  measureText(text: string): { width: number }
  font?: string
  letterSpacing?: string
}

export interface LineLayout {
  text: string
  runs: BidiRun[]
  rtl: boolean
  width: number
  fontSize: number
}

export interface ElementLayout {
  rect: Rect
  fontSize: number
  lineHeightPx: number
  lines: LineLayout[]
  totalHeight: number
  maxWidth: number
  align: TextStyle['align']
  verticalAlign: TextStyle['verticalAlign']
  /** true when the text had to shrink below the requested size */
  autoFitted: boolean
  /** false when even the minimum font size does not fit (text will be clipped) */
  fits: boolean
}

export function measureLine(
  ctx: MeasureCtx,
  text: string,
  rtl: boolean,
  letterSpacing: number
): number {
  const runs = bidiRuns(text, rtl)
  let w = 0
  for (const run of runs) w += measureRun(ctx, run.text, letterSpacing)
  return w
}

export function measureRun(ctx: MeasureCtx, text: string, letterSpacing: number): number {
  const base = ctx.measureText(text).width
  if (!letterSpacing) return base
  const n = Array.from(text).length
  return base + Math.max(0, n - 1) * letterSpacing
}

function lineSpacing(style: TextStyle, lineText: string): number {
  // §17.7 — letter spacing breaks Arabic joining, so it is ignored for Arabic text
  return hasArabic(lineText) ? 0 : style.letterSpacing
}

/**
 * Compute the exact text layout for an element.
 * Used identically by the DOM OverlayStage and the PNG rasterizer.
 */
export function layoutElement(
  el: TextElement,
  text: string,
  ctx: MeasureCtx,
  options: { bullet?: boolean } = {}
): ElementLayout {
  const style = el.style
  const direction = el.style.direction
  // split on the logical breaks *before* uppercasing, so a `\n` escape never becomes `\N`
  const logicalLines = splitLines(text ?? '').map((line) => applyUppercase(line, style.uppercase))
  const logical = logicalLines.join('\n')
  const paraRtl = paragraphRtl(logical, direction)

  const bullet = options.bullet ? '•  ' : ''
  const maxWidth = el.rect.width
  const maxHeight = el.rect.height

  const build = (fontSize: number): ElementLayout => {
    const lineHeightPx = fontSize * style.lineHeight
    const lines: LineLayout[] = logicalLines.map((rawLine, idx) => {
      const lineText = idx === 0 ? bullet + rawLine : rawLine
      const rtl = idx === 0 && bullet ? paraRtl : paraRtl
      const runs = bidiRuns(lineText, rtl)
      const spacing = lineSpacing(style, lineText)
      let width = 0
      for (const run of runs) width += measureRun(ctx, run.text, spacing)
      return { text: lineText, runs, rtl, width, fontSize }
    })
    const totalHeight = lines.length * lineHeightPx
    const widest = lines.reduce((m, l) => Math.max(m, l.width), 0)
    return {
      rect: el.rect,
      fontSize,
      lineHeightPx,
      lines,
      totalHeight,
      maxWidth: widest,
      align: style.align,
      verticalAlign: style.verticalAlign,
      autoFitted: fontSize !== style.fontSize,
      fits: widest <= maxWidth + 0.5 && totalHeight <= maxHeight + 0.5
    }
  }

  ctx.font = fontCss(style.fontFamily, style.fontWeight, style.fontSize)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
  let layout = build(style.fontSize)

  if (el.autoFit.enabled && (!layout.fits)) {
    const min = Math.max(1, Math.min(el.autoFit.minFontSize, style.fontSize))
    let lo = min
    let hi = style.fontSize
    // binary search the largest size that fits (§17.8: width *and* height)
    for (let i = 0; i < 24 && hi - lo > 0.5; i++) {
      const mid = (lo + hi) / 2
      ctx.font = fontCss(style.fontFamily, style.fontWeight, mid)
      const candidate = build(mid)
      if (candidate.fits) lo = mid
      else hi = mid
    }
    ctx.font = fontCss(style.fontFamily, style.fontWeight, lo)
    const fitted = build(lo)
    if (fitted.fits || lo <= min) layout = fitted.fits ? fitted : build(min)
    else layout = fitted
    layout.autoFitted = true
  }
  return layout
}

/* ------------------------------ drawing ops ------------------------------ */

export interface DrawTextRun {
  text: string
  x: number
  width: number
  rtl: boolean
}

export interface DrawLine {
  runs: DrawTextRun[]
  /** all runs share this baseline */
  baseline: number
  y: number
  height: number
  fontSize: number
}

export interface DrawText {
  kind: 'text'
  rect: Rect
  fontSize: number
  lineHeightPx: number
  x: number
  y: number
  width: number
  height: number
  align: TextStyle['align']
  fontFamily: string
  fontWeight: number
  color: string
  stroke: { color: string; width: number } | null
  shadow: { color: string; blur: number; offsetX: number; offsetY: number } | null
  background: { color: string; paddingX: number; paddingY: number; radius: number } | null
  letterSpacing: number
  direction: 'rtl' | 'ltr'
  verticalAlign: TextStyle['verticalAlign']
  lines: DrawLine[]
  clipped: boolean
}

export interface DrawImage {
  kind: 'image'
  src: string
  rect: Rect
  opacity: number
}

export interface DrawBox {
  kind: 'box'
  rect: Rect
  fill: string | null
  stroke: { color: string; width: number } | null
  radius: number
}

export type DrawOp = DrawBox | DrawImage | DrawText

export interface OverlaySpec {
  width: number
  height: number
  ops: DrawOp[]
  /** §15.2 capture validation: the spec must produce a full-canvas transparent PNG */
  transparent: boolean
}

/** CSS-style baseline offset for DOM parity (spacing always 'normal' during measurement). */
export function baselineOffset(fontSize: number, lineHeightPx: number): number {
  const half = (lineHeightPx - fontSize) / 2
  return half + fontSize * 0.8
}

function resolveAlignX(align: TextStyle['align'], boxWidth: number, contentWidth: number): number {
  const free = boxWidth - contentWidth
  if (align === 'left') return 0
  if (align === 'right') return free
  return free / 2
}

function resolveAlignY(
  verticalAlign: TextStyle['verticalAlign'],
  boxHeight: number,
  contentHeight: number
): number {
  if (verticalAlign === 'top') return 0
  if (verticalAlign === 'bottom') return boxHeight - contentHeight
  return (boxHeight - contentHeight) / 2
}

export function textOp(
  el: TextElement,
  text: string,
  ctx: MeasureCtx,
  options: { bullet?: boolean; minFontSize?: number; clipRect?: Rect } = {}
): DrawText {
  const style = el.style
  const layout = layoutElement(el, text, ctx, options)
  const box = el.rect
  const contentWidth = layout.maxWidth
  const startX = box.x + resolveAlignX(style.align, box.width, contentWidth)
  const startY = box.y + resolveAlignY(style.verticalAlign, box.height, layout.totalHeight)
  const direction: 'rtl' | 'ltr' = paragraphRtl(text, style.direction) ? 'rtl' : 'ltr'

  const lines: DrawLine[] = layout.lines.map((line, idx) => {
    const y = startY + idx * layout.lineHeightPx
    const baseline = y + baselineOffset(layout.fontSize, layout.lineHeightPx)
    const spacing = lineSpacing(style, line.text)
    // Runs are already in visual order; each one is drawn at its cursor position.
    let cursor = startX
    const runs: DrawTextRun[] = []
    for (const run of line.runs) {
      const w = measureRun(ctx, run.text, spacing)
      runs.push({ text: run.text, x: cursor, width: w, rtl: run.rtl })
      cursor += w
    }
    return { runs, baseline, y, height: layout.lineHeightPx, fontSize: layout.fontSize }
  })

  return {
    kind: 'text',
    rect: el.rect,
    fontSize: layout.fontSize,
    lineHeightPx: layout.lineHeightPx,
    x: startX,
    y: startY,
    width: contentWidth,
    height: layout.totalHeight,
    align: style.align,
    fontFamily: style.fontFamily,
    fontWeight: style.fontWeight,
    color: style.color,
    stroke: style.stroke,
    shadow: style.shadow,
    background: style.background,
    letterSpacing: style.letterSpacing,
    direction,
    verticalAlign: style.verticalAlign,
    lines,
    clipped: !layout.fits
  }
}

export function backgroundOp(
  t: Template,
  assets: Record<string, string> = {}
): DrawOp {
  const bg: Background = t.background
  const rect: Rect = { x: 0, y: 0, width: t.canvas.width, height: t.canvas.height }
  if (bg.type === 'image' && bg.image) {
    return { kind: 'image', src: assets[bg.image] ?? bg.image, rect, opacity: 1 }
  }
  if (bg.type === 'gradient' && bg.gradient) {
    return {
      kind: 'box',
      rect,
      fill: gradientToCss(bg.gradient),
      stroke: null,
      radius: 0
    }
  }
  return { kind: 'box', rect, fill: bg.color, stroke: null, radius: 0 }
}

export function gradientToCss(g: { from: string; to: string; angle: number }): string {
  // CSS `linear-gradient(angle, from, to)`; the rasterizer parses this exact syntax.
  return `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})`
}

export function parseGradient(value: string): { angle: number; from: string; to: string } | null {
  const m = /^linear-gradient\(\s*(-?[\d.]+)deg\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)$/.exec(value)
  if (!m) return null
  return { angle: Number(m[1]), from: m[2].trim(), to: m[3].trim() }
}

export interface OverlaySpecInput {
  design: Template
  /** text content per element (already resolved: ranking number, titles...) */
  texts: Record<ElementKey, string>
  /** template-relative asset path → absolute path */
  assets?: Record<string, string>
  /** restrict to a sub-set of elements (used for item previews) */
  only?: ElementKey[]
  /** the template editor's sample-content mode */
  mainTitleBullet?: boolean
}

/** The single spec that both the Preview OverlayStage and the PNG rasterizer consume. */
export function buildOverlaySpec(input: OverlaySpecInput, ctx: MeasureCtx): OverlaySpec {
  const { design, texts, assets = {} } = input
  const ops: DrawOp[] = []

  const vb = design.videoBox
  if (vb.border && vb.border.width > 0) {
    ops.push({
      kind: 'box',
      rect: vb.rect,
      fill: null,
      stroke: { color: vb.border.color, width: vb.border.width },
      radius: 0
    })
  }

  for (const deco of design.decorations) {
    ops.push({
      kind: 'image',
      src: assets[deco.file] ?? deco.file,
      rect: deco.rect,
      opacity: deco.opacity
    })
  }

  const order: ElementKey[] = ['mainTitle', 'rankNumber', 'itemTitle', 'itemSubtitle']
  for (const key of order) {
    if (input.only && !input.only.includes(key)) continue
    const el = design.elements[key]
    if (!el.enabled) continue
    const text = texts[key] ?? ''
    const bullet = key === 'mainTitle' ? input.mainTitleBullet : false
    if (!el.text && !text && !bullet) continue
    ops.push(textOp(el, text, ctx, { bullet }))
  }

  return { width: design.canvas.width, height: design.canvas.height, ops, transparent: true }
}

/** Text content for a resolved slot (used by Preview + rasterizer). */
export function elementTexts(mainTitle: string, rankText: string, title: string, subtitle: string): Record<ElementKey, string> {
  return {
    mainTitle,
    rankNumber: rankText,
    itemTitle: title,
    itemSubtitle: subtitle
  }
}

/** Background-only spec (one PNG per render job). */
export function buildBackgroundSpec(design: Template, assets: Record<string, string> = {}): OverlaySpec {
  return {
    width: design.canvas.width,
    height: design.canvas.height,
    ops: [backgroundOp(design, assets)],
    transparent: false
  }
}

/** Foreground spec: video-box border + decorations + all text elements. */
export function buildForegroundSpec(
  design: Template,
  texts: Record<ElementKey, string>,
  assets: Record<string, string> = {}
): OverlaySpec {
  const ops: DrawOp[] = []
  const vb = design.videoBox
  if (vb.border && vb.border.width > 0) {
    ops.push({
      kind: 'box',
      rect: vb.rect,
      fill: null,
      stroke: { color: vb.border.color, width: vb.border.width },
      radius: 0
    })
  }
  for (const deco of design.decorations) {
    ops.push({
      kind: 'image',
      src: assets[deco.file] ?? deco.file,
      rect: deco.rect,
      opacity: deco.opacity
    })
  }
  const measure = measuringContext()
  const order: ElementKey[] = ['mainTitle', 'rankNumber', 'itemTitle', 'itemSubtitle']
  for (const key of order) {
    const el = design.elements[key]
    if (!el.enabled) continue
    const text = texts[key] ?? ''
    if (!el.text && !text) continue
    ops.push(textOp(el, text, measure))
  }
  return { width: design.canvas.width, height: design.canvas.height, ops, transparent: true }
}

/**
 * Drawing-size-only measuring context. Only `measureText` is used here, which
 * Skia/Chromium compute from the same font metrics — the real pixels are laid out
 * by the rasterizer and by the DOM with these exact numbers.
 */
let sharedMeasure: MeasureCtx | null = null
export function setMeasuringContext(ctx: MeasureCtx | null): void {
  sharedMeasure = ctx
}
export function measuringContext(): MeasureCtx {
  if (!sharedMeasure) {
    throw new Error('measuring context not initialised (call setMeasuringContext first)')
  }
  return sharedMeasure
}

/** Scale a design (used for template thumbnails, 270×480 ≈ 0.25×). */
export function scaleDesign(design: Template, scale: number): Template {
  const s = (r: Rect): Rect => ({
    x: r.x * scale,
    y: r.y * scale,
    width: r.width * scale,
    height: r.height * scale
  })
  const scaleElement = (el: TextElement): TextElement => ({
    ...el,
    rect: s(el.rect),
    style: {
      ...el.style,
      fontSize: el.style.fontSize * scale,
      letterSpacing: el.style.letterSpacing * scale,
      stroke: el.style.stroke ? { ...el.style.stroke, width: el.style.stroke.width * scale } : null,
      shadow: el.style.shadow
        ? {
            ...el.style.shadow,
            blur: el.style.shadow.blur * scale,
            offsetX: el.style.shadow.offsetX * scale,
            offsetY: el.style.shadow.offsetY * scale
          }
        : null,
      background: el.style.background
        ? {
            ...el.style.background,
            paddingX: el.style.background.paddingX * scale,
            paddingY: el.style.background.paddingY * scale,
            radius: el.style.background.radius * scale
          }
        : null
    },
    autoFit: { ...el.autoFit, minFontSize: el.autoFit.minFontSize * scale }
  })
  return {
    ...design,
    canvas: {
      ...design.canvas,
      width: Math.round(design.canvas.width * scale),
      height: Math.round(design.canvas.height * scale)
    },
    videoBox: {
      ...design.videoBox,
      rect: s(design.videoBox.rect),
      border: design.videoBox.border
        ? { ...design.videoBox.border, width: design.videoBox.border.width * scale }
        : null
    },
    elements: {
      mainTitle: scaleElement(design.elements.mainTitle),
      rankNumber: scaleElement(design.elements.rankNumber),
      itemTitle: scaleElement(design.elements.itemTitle),
      itemSubtitle: scaleElement(design.elements.itemSubtitle)
    },
    decorations: design.decorations.map((d) => ({ ...d, rect: s(d.rect) }))
  }
}
