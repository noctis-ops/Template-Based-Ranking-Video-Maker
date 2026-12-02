import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Template } from '@shared/schema'

export type StageTarget =
  | 'background'
  | 'videoBox'
  | 'mainTitle'
  | 'rankNumber'
  | 'itemTitle'
  | 'itemSubtitle'
export type ElementTarget = 'mainTitle' | 'rankNumber' | 'itemTitle' | 'itemSubtitle'

interface StageProps {
  design: Template
  children?: ReactNode
  /** extra absolutely positioned layers above everything else */
  overlay?: ReactNode
  className?: string
  /** stage fade simulated for `fade` transitions */
  opacity?: number
  /** editing affordances (selection outlines, dragging) */
  interactive?: boolean
  onSelect?: (target: StageTarget) => void
  onRectPreview?: (target: ElementTarget, rect: { x: number; y: number; width: number; height: number }) => void
  onRectCommit?: (target: ElementTarget, rect: { x: number; y: number; width: number; height: number }) => void
  selected?: string | null
  showGuides?: boolean
}

/**
 * §14 — Stage: canvas-sized container scaled with a transform so that every
 * child keeps working in real canvas pixels (the same numbers the renderer uses).
 */
export function Stage({
  design,
  children,
  overlay,
  className,
  opacity = 1,
  interactive = false,
  onSelect,
  onRectPreview,
  onRectCommit,
  selected,
  showGuides = true
}: StageProps): React.JSX.Element {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.35)

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const compute = (): void => {
      const rect = el.getBoundingClientRect()
      const padding = 8
      const s = Math.min(
        (rect.width - padding) / design.canvas.width,
        (rect.height - padding) / design.canvas.height
      )
      setScale(Math.max(0.05, s))
    }
    compute()
    const observer = new ResizeObserver(compute)
    observer.observe(el)
    return () => observer.disconnect()
  }, [design.canvas.width, design.canvas.height])

  return (
    <div className={`stage-wrap ${className ?? ''}`} ref={wrapRef}>
      <div
        className="stage"
        style={{
          width: design.canvas.width,
          height: design.canvas.height,
          transform: `scale(${scale})`,
          opacity,
          position: 'relative'
        }}
      >
        <div className="stage-inner">
          {children}
          {showGuides && interactive && (
            <StageGuides
              design={design}
              selected={selected}
              onSelect={onSelect}
              onRectPreview={onRectPreview}
              onRectCommit={onRectCommit}
              scale={scale}
              interactive={interactive}
            />
          )}
        </div>
        {overlay}
      </div>
    </div>
  )
}

interface GuideProps {
  design: Template
  selected?: string | null
  onSelect?: StageProps['onSelect']
  onRectPreview?: StageProps['onRectPreview']
  onRectCommit?: StageProps['onRectCommit']
  scale: number
  interactive: boolean
}

function StageGuides({ design, selected, onSelect, onRectPreview, onRectCommit, scale, interactive }: GuideProps): React.JSX.Element {
  const dragRef = useRef<{
    key: ElementTarget
    startX: number
    startY: number
    origin: { x: number; y: number; width: number; height: number }
  } | null>(null)

  useEffect(() => {
    const move = (e: PointerEvent): void => {
      const drag = dragRef.current
      if (!drag) return
      const dx = (e.clientX - drag.startX) / scale
      const dy = (e.clientY - drag.startY) / scale
      const next = {
        ...drag.origin,
        x: Math.round(drag.origin.x + dx),
        y: Math.round(drag.origin.y + dy)
      }
      onRectPreview?.(drag.key, next)
    }
    const up = (e: PointerEvent): void => {
      const drag = dragRef.current
      if (!drag) return
      const dx = (e.clientX - drag.startX) / scale
      const dy = (e.clientY - drag.startY) / scale
      const next = {
        ...drag.origin,
        x: Math.round(drag.origin.x + dx),
        y: Math.round(drag.origin.y + dy)
      }
      dragRef.current = null
      onRectCommit?.(drag.key, next)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [scale, onRectPreview, onRectCommit])

  const keys = ['mainTitle', 'rankNumber', 'itemTitle', 'itemSubtitle'] as const
  const vb = design.videoBox.rect
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <div
        onClick={() => onSelect?.('videoBox')}
        style={{
          position: 'absolute',
          left: vb.x,
          top: vb.y,
          width: vb.width,
          height: vb.height,
          border: `2px ${selected === 'videoBox' ? 'solid #7c5cff' : 'dashed rgba(255,255,255,0.22)'}`,
          pointerEvents: 'auto',
          cursor: 'pointer'
        }}
      />
      {keys.map((key) => {
        const rect = design.elements[key].rect
        const isSelected = selected === key
        return (
          <div
            key={key}
            onPointerDown={(e) => {
              if (!interactive) return
              e.preventDefault()
              onSelect?.(key)
              dragRef.current = {
                key,
                startX: e.clientX,
                startY: e.clientY,
                origin: rect
              }
            }}
            style={{
              position: 'absolute',
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
              border: `2px ${isSelected ? 'solid #7c5cff' : 'dashed rgba(255,255,255,0.16)'}`,
              background: isSelected ? 'rgba(124,92,255,0.08)' : 'transparent',
              pointerEvents: 'auto',
              cursor: 'move'
            }}
          />
        )
      })}
    </div>
  )
}
