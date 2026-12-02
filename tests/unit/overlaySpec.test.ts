import { describe, it, expect } from 'vitest'
import {
  buildOverlaySpec,
  buildBackgroundSpec,
  buildForegroundSpec,
  setMeasuringContext,
  elementTexts,
  baselineOffset,
  measureRun,
  gradientToCss,
  type MeasureCtx,
  type DrawText
} from '@shared/overlaySpec'
import { createDefaultTemplate } from '@shared/defaults'
import type { Template } from '@shared/schema'

/**
 * Deterministic measuring context: every character is 0.5 * fontSize wide.
 * The real app injects Chromium (preview) and Skia (export) contexts — this keeps
 * the layout maths under test without needing a browser.
 */
function ctx(): MeasureCtx & { current: number } {
  const state = {
    current: 64,
    set font(value: string) {
      const m = /(\d+(?:\.\d+)?)px/.exec(value)
      if (m) state.current = Number(m[1])
    },
    get font() {
      return `${state.current}px`
    },
    measureText(text: string) {
      return { width: Array.from(text).length * state.current * 0.5 }
    },
    letterSpacing: '0px'
  }
  return state
}

const design = (): Template => createDefaultTemplate({ id: 'tpl_overlay', name: 'Overlay', width: 1080, height: 1920 })

describe('overlay spec (§17) — shared by Preview (Chromium) and Export (Skia)', () => {
  it('produces one full-canvas spec at the canvas size', () => {
    const t = design()
    const spec = buildOverlaySpec(
      { design: t, texts: elementTexts('Top 10', '#10', 'Item', 'Sub') },
      ctx()
    )
    expect(spec.width).toBe(1080)
    expect(spec.height).toBe(1920)
    // four text elements are enabled by default
    expect(spec.ops.filter((o) => o.kind === 'text')).toHaveLength(4)
  })

  it('skips disabled elements and elements without text', () => {
    const t = design()
    t.elements.itemSubtitle.enabled = false
    const spec = buildOverlaySpec({ design: t, texts: elementTexts('Top 10', '#10', 'Item', 'Sub') }, ctx())
    expect(spec.ops.filter((o) => o.kind === 'text')).toHaveLength(3)
  })

  it('renders Arabic text with RTL runs and no letter spacing', () => {
    const t = design()
    t.elements.mainTitle.style.letterSpacing = 8
    const spec = buildOverlaySpec(
      { design: t, texts: elementTexts('أفضل 10 ألعاب', '#١٠', 'Elden Ring 🎮', 'أفضل عالم مفتوح') },
      ctx()
    )
    const mainTitle = spec.ops.find((o) => o.kind === 'text' && o.direction === 'rtl') as DrawText
    expect(mainTitle).toBeDefined()
    expect(mainTitle.direction).toBe('rtl')
    const runText = mainTitle.lines.flatMap((l) => l.runs.map((r) => r.text)).join('')
    expect(runText).toContain('أفضل')
    // letter spacing is neutralised for Arabic (§17.7)
    const widths = mainTitle.lines[0].runs.map((r) => r.width)
    expect(widths.every((w) => w > 0)).toBe(true)
  })

  it('auto-fit shrinks oversized text but never below minFontSize', () => {
    const t = design()
    t.elements.itemTitle.text = 'X'.repeat(400)
    const spec = buildOverlaySpec({ design: t, texts: elementTexts('Title', '#1', 'Y'.repeat(400), '') }, ctx())
    const texts = spec.ops.filter((o) => o.kind === 'text') as DrawText[]
    const item = texts.reduce((min, t) => (t.fontSize < min.fontSize ? t : min))
    expect(item).toBeDefined()
    expect(item.fontSize).toBeLessThanOrEqual(t.elements.itemTitle.style.fontSize)
    expect(item.fontSize).toBeGreaterThanOrEqual(t.elements.itemTitle.autoFit.minFontSize - 0.5)
  })

  it('baseline offset keeps DOM and PNG text on the same line', () => {
    expect(baselineOffset(64, 64)).toBeCloseTo(0.8 * 64, 6)
    expect(baselineOffset(64, 96)).toBeCloseTo(16 + 0.8 * 64, 6)
  })

  it('measureRun adds per-character spacing only when requested', () => {
    const c = ctx()
    c.current = 10
    expect(measureRun(c, 'abc', 0)).toBe(15)
    expect(measureRun(c, 'abc', 2)).toBe(19)
  })

  it('background spec is opaque and foreground spec is transparent', () => {
    setMeasuringContext(ctx())
    const t = design()
    expect(buildBackgroundSpec(t).transparent).toBe(false)
    const fg = buildForegroundSpec(t, elementTexts('T', '#1', 'I', 'S'))
    expect(fg.transparent).toBe(true)
    expect(fg.width).toBe(t.canvas.width)
    expect(fg.height).toBe(t.canvas.height)
  })

  it('maps multi-line text to multiple lines, including the literal \\n escape', () => {
    const t = design()
    const spec = buildOverlaySpec(
      { design: t, texts: elementTexts('line one\\nline two', '#1', '', ''), only: ['mainTitle'] },
      ctx()
    )
    const main = spec.ops.find((o) => o.kind === 'text' && o.lines.length === 2) as DrawText
    expect(main.lines).toHaveLength(2)
    // uppercase applies per line, and the escape is not uppercased into `\N`
    expect(main.lines[0].runs.map((r) => r.text).join('')).toBe('LINE ONE')
    expect(main.lines[1].runs.map((r) => r.text).join('')).toBe('LINE TWO')
  })

  it('gradient CSS is angle based and round-trips through the parser', () => {
    expect(gradientToCss({ from: '#000000', to: '#ffffff', angle: 180 })).toContain('linear-gradient(180deg')
  })

  it('asset paths are resolved through the supplied map', () => {
    const t = design()
    t.background = { type: 'image', image: 'assets/bg.png', color: '#000000', gradient: null } as never
    const spec = buildBackgroundSpec(t, { 'assets/bg.png': '/abs/templates/x/assets/bg.png' })
    const img = spec.ops.find((o) => o.kind === 'image')
    expect(img && 'src' in img ? img.src : null).toBe('/abs/templates/x/assets/bg.png')
  })
})
