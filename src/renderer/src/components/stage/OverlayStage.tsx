import type { CSSProperties } from 'react'
import { useMemo } from 'react'
import type { OverlaySpec } from '@shared/overlaySpec'
import { fontStack } from '@shared/fonts'
import { cssBox, toCssText } from './overlayCss'

/** CSS text is anchored at its top edge; the shared layout anchors at the alphabetic baseline. */
const ASCENT_RATIO = 0.8

interface Props {
  spec: OverlaySpec
  className?: string
  /** absolute scale factor of the canvas (stage zoom) */
  scale?: number
  /** asset src resolver (template-relative path → rvm:// url) */
  resolveAsset?: (rel: string) => string
}

/**
 * The one and only text renderer. It is mounted in the Preview and its exact
 * geometry is reproduced pixel-for-pixel by the PNG rasterizer at export time
 * (both consume the same `OverlaySpec`). §15.2 / §17.11
 */
export function OverlayStage({ spec, className, resolveAsset }: Props): React.JSX.Element {
  const ops = useMemo(() => spec.ops, [spec])
  return (
    <div
      className={className}
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none'
      }}
    >
      {ops.map((op, index) => {
        if (op.kind === 'box') {
          const box = cssBox(op)
          const style: CSSProperties = {
            position: 'absolute',
            left: box.box.left,
            top: box.box.top,
            width: box.box.width,
            height: box.box.height,
            borderRadius: box.radius,
            background: box.fill ?? 'transparent'
          }
          if (box.stroke) {
            style.outline = `${box.stroke.width}px solid ${box.stroke.color}`
            style.outlineOffset = `-${box.stroke.width}px`
            style.boxSizing = 'border-box'
          }
          return <div key={`box-${index}`} style={style} />
        }
        if (op.kind === 'image') {
          const src = resolveAsset ? resolveAsset(op.src) : op.src
          return (
            <img
              key={`img-${index}`}
              src={src}
              alt=""
              draggable={false}
              style={{
                position: 'absolute',
                left: op.rect.x,
                top: op.rect.y,
                width: op.rect.width,
                height: op.rect.height,
                opacity: op.opacity,
                objectFit: 'contain'
              }}
            />
          )
        }
        const text = toCssText(op)
        const family = fontStack(text.fontFamily, text.fontWeight)
        const wrapper: CSSProperties = {
          position: 'absolute',
          left: text.box.left,
          top: text.box.top,
          width: text.box.width,
          height: text.box.height,
          overflow: text.clipped ? 'hidden' : 'visible'
        }
        return (
          <div key={`text-${index}`} style={wrapper}>
            {text.background && (
              <div
                style={{
                  position: 'absolute',
                  left: -text.background.paddingX,
                  top: -text.background.paddingY,
                  width: text.textWidth + text.background.paddingX * 2,
                  height: text.textHeight + text.background.paddingY * 2,
                  borderRadius: text.background.radius,
                  background: text.background.color
                }}
              />
            )}
            {text.lines.map((line, lineIndex) => (
              <div key={`line-${lineIndex}`} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 0 }}>
                {line.runs.map((run, runIndex) => (
                  <span
                    key={`run-${runIndex}`}
                    style={{
                      position: 'absolute',
                      left: run.x,
                      top: line.baseline - line.fontSize * ASCENT_RATIO,
                      fontFamily: family,
                      fontSize: line.fontSize,
                      fontWeight: text.fontWeight,
                      lineHeight: 1,
                      color: text.color,
                      letterSpacing: text.letterSpacing || undefined,
                      whiteSpace: 'pre',
                      // Chromium handles Arabic shaping + bidi inside the run
                      direction: run.rtl ? 'rtl' : 'ltr',
                      unicodeBidi: 'isolate',
                      WebkitTextStroke: text.stroke
                        ? `${text.stroke.width}px ${text.stroke.color}`
                        : undefined,
                      paintOrder: 'stroke fill',
                      textShadow: text.shadow
                        ? `${text.shadow.offsetX}px ${text.shadow.offsetY}px ${text.shadow.blur}px ${text.shadow.color}`
                        : undefined
                    }}
                  >
                    {run.text}
                  </span>
                ))}
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
