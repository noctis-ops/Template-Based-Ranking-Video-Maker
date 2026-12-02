import { useEffect, useMemo, useState } from 'react'
import type { Template } from '@shared/schema'
import { buildOverlaySpec, type OverlaySpec } from '@shared/overlaySpec'
import { fontCss, resolveFace } from '@shared/fonts'
import { fontsReady } from './fonts'

let measureCanvas: HTMLCanvasElement | null = null
let measureCtx: CanvasRenderingContext2D | null = null

function getMeasureCtx(): CanvasRenderingContext2D {
  if (!measureCtx) {
    measureCanvas = document.createElement('canvas')
    measureCanvas.width = 8
    measureCanvas.height = 8
    measureCtx = measureCanvas.getContext('2d')
  }
  if (!measureCtx) throw new Error('2D canvas context is unavailable')
  return measureCtx
}

export interface OverlayTexts {
  mainTitle?: string
  rankNumber?: string
  itemTitle?: string
  itemSubtitle?: string
  textOverride?: Record<string, string>
}

function familiesOf(design: Template): string[] {
  return Object.values(design.elements)
    .map((el) => el.style.fontFamily)
    .filter((f) => Boolean(f))
}

/**
 * Builds the shared overlay spec with the DOM's own font metrics and waits for
 * the fonts to be ready first, so the first painted frame is already correct.
 */
export function useOverlaySpec(
  design: Template,
  texts: OverlayTexts,
  deps: unknown[] = []
): OverlaySpec | null {
  const [fontsLoaded, setFontsLoaded] = useState(false)

  useEffect(() => {
    let cancelled = false
    void fontsReady(familiesOf(design)).then(() => {
      if (!cancelled) setFontsLoaded(true)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familiesOf(design).join('|')])

  const assetsKey = useMemo(() => {
    const parts: string[] = []
    if (design.background.image) parts.push(design.background.image)
    for (const d of design.decorations) parts.push(d.file)
    return parts.join('|')
  }, [design])

  return useMemo(() => {
    const ctx = getMeasureCtx()
    // start from a known state so measurements always use the exact face
    ctx.letterSpacing = '0px'
    const full = {
      mainTitle: texts.mainTitle ?? design.elements.mainTitle.text ?? '',
      rankNumber: texts.rankNumber ?? '',
      itemTitle: texts.itemTitle ?? '',
      itemSubtitle: texts.itemSubtitle ?? '',
      ...(texts.textOverride ?? {})
    }
    const spec = buildOverlaySpec(
      { design, texts: full as never, assets: {} },
      {
        measureText: (text: string) => ctx.measureText(text),
        set font(value: string) {
          ctx.font = value
        },
        get font() {
          return ctx.font
        }
      }
    )
    void resolveFace
    void fontCss
    return spec
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design, fontsLoaded, assetsKey, ...deps])
}

export function resetMeasureContext(): void {
  measureCtx = null
  measureCanvas = null
}
