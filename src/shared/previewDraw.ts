import type { OverlaySpec, DrawText, DrawOp } from './overlaySpec'
import { parseGradient } from './overlaySpec'
import { fontCss as sharedFontCss } from './fonts'
import { hasArabic } from './text'

/**
 * The only drawing implementation for an `OverlaySpec`.
 *
 * It runs against the 2D context *type* only, so the very same code executes in
 * two places:
 *  - the hidden overlay page inside Chromium (export capture, §15.2), and
 *  - the Skia rasterizer used by template thumbnails, previews and the
 *    documented fallback when a capture cannot be taken.
 *
 * Sharing the routine is what guarantees "Preview text == Export text": geometry
 * comes from `overlaySpec`, pixels from this function.
 */

function applyFill(ctx: Painter, spec: DrawOp, rect: { x: number; y: number; width: number; height: number }, radius: number): boolean {
  if (spec.kind !== 'box' || !spec.fill) return false
  const gradient = parseGradient(spec.fill)
  ctx.save()
  roundedPath(ctx, rect, radius)
  if (gradient) {
    const angle = ((gradient.angle - 90) * Math.PI) / 180
    const cx = rect.x + rect.width / 2
    const cy = rect.y + rect.height / 2
    const len = Math.abs(rect.width * Math.cos(angle)) + Math.abs(rect.height * Math.sin(angle))
    const dx = (Math.cos(angle) * len) / 2
    const dy = (Math.sin(angle) * len) / 2
    const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy)
    g.addColorStop(0, gradient.from)
    g.addColorStop(1, gradient.to)
    ctx.fillStyle = g
  } else {
    ctx.fillStyle = spec.fill
  }
  ctx.fill()
  ctx.restore()
  return true
}

function roundedPath(
  ctx: Painter,
  rect: { x: number; y: number; width: number; height: number },
  radius: number
): void {
  const r = Math.max(0, Math.min(radius, rect.width / 2, rect.height / 2))
  ctx.beginPath()
  if (r <= 0) {
    ctx.rect(rect.x, rect.y, rect.width, rect.height)
    return
  }
  ctx.moveTo(rect.x + r, rect.y)
  ctx.lineTo(rect.x + rect.width - r, rect.y)
  ctx.arcTo(rect.x + rect.width, rect.y, rect.x + rect.width, rect.y + r, r)
  ctx.lineTo(rect.x + rect.width, rect.y + rect.height - r)
  ctx.arcTo(rect.x + rect.width, rect.y + rect.height, rect.x + rect.width - r, rect.y + rect.height, r)
  ctx.lineTo(rect.x + r, rect.y + rect.height)
  ctx.arcTo(rect.x, rect.y + rect.height, rect.x, rect.y + rect.height - r, r)
  ctx.lineTo(rect.x, rect.y + r)
  ctx.arcTo(rect.x, rect.y, rect.x + r, rect.y, r)
  ctx.closePath()
}

/** Loader for image ops — Chromium `Image`, Skia `Image` or anything drawable. */
export type ImageLoader = (src: string) => Promise<unknown | null>

type Painter = Pick<
  CanvasRenderingContext2D,
  | 'save'
  | 'restore'
  | 'beginPath'
  | 'rect'
  | 'moveTo'
  | 'lineTo'
  | 'arcTo'
  | 'closePath'
  | 'fill'
  | 'stroke'
  | 'createLinearGradient'
  | 'clip'
  | 'measureText'
  | 'fillText'
  | 'strokeText'
  | 'clearRect'
> & {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fillStyle: any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  strokeStyle: any
  lineWidth: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lineJoin: any
  miterLimit: number
  globalAlpha: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  textBaseline: any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  textAlign: any
  font: string
  shadowColor: string
  shadowBlur: number
  shadowOffsetX: number
  shadowOffsetY: number
  /** Chromium and Skia accept different image types; the loader guarantees a match. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  drawImage: (...args: any[]) => void
}

/** Render a spec onto any 2D context (Chromium canvas or Skia canvas). */
export async function drawSpec(
  ctx: Painter,
  spec: OverlaySpec,
  loadImage: ImageLoader
): Promise<void> {
  for (const op of spec.ops) {
    if (op.kind === 'box') {
      if (op.fill) applyFill(ctx, op, op.rect, op.radius)
      if (op.stroke && op.stroke.width > 0) {
        ctx.save()
        roundedPath(ctx, op.rect, op.radius)
        ctx.strokeStyle = op.stroke.color
        ctx.lineWidth = op.stroke.width
        ctx.stroke()
        ctx.restore()
      }
    } else if (op.kind === 'image') {
      await drawImage(ctx, op, loadImage)
    } else if (op.kind === 'text') {
      drawText(ctx, op)
    }
  }
}

async function drawImage(
  ctx: Painter,
  op: Extract<DrawOp, { kind: 'image' }>,
  loadImage: ImageLoader
): Promise<void> {
  const img = await loadImage(op.src).catch(() => null)
  if (!img) return
  ctx.save()
  ctx.globalAlpha = op.opacity
  ctx.drawImage(img, op.rect.x, op.rect.y, op.rect.width, op.rect.height)
  ctx.restore()
}

/** Draw a text op exactly as `layoutElement` positioned it. */
export function drawText(ctx: Painter, op: DrawText): void {
  ctx.save()
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.font = sharedFontCss(op.fontFamily, op.fontWeight, op.fontSize)

  if (op.background) {
    const pad = { x: op.background.paddingX, y: op.background.paddingY }
    const rect = {
      x: op.x - pad.x,
      y: op.y - pad.y,
      width: op.width + pad.x * 2,
      height: op.height + pad.y * 2
    }
    ctx.save()
    roundedPath(ctx, rect, op.background.radius)
    ctx.fillStyle = op.background.color
    ctx.fill()
    ctx.restore()
  }

  if (op.clipped) {
    ctx.beginPath()
    ctx.rect(op.rect.x, op.rect.y - op.fontSize * 0.5, op.rect.width, op.rect.height + op.fontSize)
    ctx.clip()
  }

  for (const line of op.lines) {
    const spacing = hasArabic(line.runs.map((r) => r.text).join('')) ? 0 : op.letterSpacing
    for (const run of line.runs) {
      drawRun(ctx, op, run.text, run.x, line.baseline, spacing)
    }
  }
  ctx.restore()
}

function drawRun(
  ctx: Painter,
  op: DrawText,
  text: string,
  x: number,
  baseline: number,
  spacing: number
): void {
  const segments = spacing > 0 ? Array.from(text) : [text]
  let cursor = x
  for (const seg of segments) {
    const w = ctx.measureText(seg).width
    if (op.shadow) {
      ctx.save()
      ctx.shadowColor = op.shadow.color
      ctx.shadowBlur = op.shadow.blur
      ctx.shadowOffsetX = op.shadow.offsetX
      ctx.shadowOffsetY = op.shadow.offsetY
      ctx.fillStyle = op.color
      ctx.fillText(seg, cursor, baseline)
      ctx.restore()
    }
    if (op.stroke && op.stroke.width > 0) {
      ctx.save()
      ctx.lineJoin = 'round'
      ctx.miterLimit = 2
      ctx.strokeStyle = op.stroke.color
      ctx.lineWidth = op.stroke.width
      ctx.strokeText(seg, cursor, baseline)
      ctx.restore()
    }
    ctx.fillStyle = op.color
    ctx.fillText(seg, cursor, baseline)
    cursor += w + spacing
  }
}

