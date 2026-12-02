import { useEffect, useMemo, useRef } from 'react'
import type { ResolvedVideo } from '@shared/resolve'
import { slotAtTime } from '@shared/resolve'
import { elementTexts } from '@shared/overlaySpec'
import { useVideoStore } from '../../stores/videoStore'
import { useMediaStore } from '../../stores/mediaStore'
import { usePreviewStore } from '../../stores/previewStore'
import { Stage } from '../../components/stage/Stage'
import { OverlayStage } from '../../components/stage/OverlayStage'
import { useOverlaySpec } from '../../lib/useOverlaySpec'
import { PreviewEngine } from '../../preview/PreviewEngine'
import { Button, IconButton } from '../../components/ui/primitives'
import { formatClock, formatTimecode } from '../../lib/format'

export function PreviewPanel({ resolved }: { resolved: ResolvedVideo | null }): React.JSX.Element {
  const instance = useVideoStore((s) => s.instance)
  const slotMedia = useVideoStore((s) => s.slotMedia)
  const selectedSlotId = useVideoStore((s) => s.selectedSlotId)
  const selectSlot = useVideoStore((s) => s.selectSlot)
  const proxyUrls = useMediaStore((s) => s.proxyUrls)
  const preview = usePreviewStore()
  const videoARef = useRef<HTMLVideoElement>(null)
  const videoBRef = useRef<HTMLVideoElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const musicRef = useRef<HTMLAudioElement>(null)
  const engineRef = useRef<PreviewEngine | null>(null)

  const selectedIndex = useMemo(() => {
    if (!instance) return 0
    const idx = instance.slots.findIndex((s) => s.id === selectedSlotId)
    return idx < 0 ? 0 : idx
  }, [instance, selectedSlotId])

  const modeRef = useRef(preview.mode)
  modeRef.current = preview.mode
  const itemRef = useRef(preview.itemIndex)
  itemRef.current = preview.mode === 'item' ? selectedIndex : preview.itemIndex
  const resolvedRef = useRef(resolved)
  resolvedRef.current = resolved
  const slotMediaRef = useRef(slotMedia)
  slotMediaRef.current = slotMedia
  const proxyRef = useRef(proxyUrls)
  proxyRef.current = proxyUrls

  useEffect(() => {
    const engine = new PreviewEngine({
      getResolved: () => resolvedRef.current,
      mode: () => modeRef.current,
      itemIndex: () => itemRef.current,
      getVideo: (which) => (which === 'A' ? videoARef.current : videoBRef.current),
      getMusic: () => musicRef.current,
      getMedia: (index) => {
        const res = resolvedRef.current
        if (!res) return null
        const slot = res.slots[index]
        if (!slot?.mediaPath || !res.slots[index].slot.media) return null
        const key = res.slots[index].slot.media!.assetKey
        const kind = res.slots[index].mediaKind ?? 'video'
        if (kind === 'image') return { url: null, kind, duration: slot.effectiveDuration }
        const facts = slotMediaRef.current[key]
        if (facts?.proxyStatus !== 'ready') return { url: null, kind, duration: slot.effectiveDuration }
        return { url: proxyRef.current[key] ?? null, kind, duration: slot.effectiveDuration }
      },
      onUpdate: (snapshot) => {
        usePreviewStore.getState().setFromEngine({
          time: snapshot.time,
          playing: snapshot.playing,
          slotIndex: snapshot.slotIndex,
          fadeOpacity: snapshot.fadeOpacity
        })
      }
    })
    engineRef.current = engine
    const off = engine.subscribe(() => undefined)
    return () => {
      off()
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  // seek item mode to the selected slot
  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    if (preview.mode === 'item') {
      engine.seek(resolved?.slots[selectedIndex]?.start ?? 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIndex, preview.mode])

  useEffect(() => {
    engineRef.current?.invalidate()
  }, [resolved])

  useEffect(() => {
    if (preview.mode === 'full') engineRef.current?.pause()
  }, [preview.mode])

  const current = resolved && instance ? (() => {
    const { index, local } = slotAtTime(resolved, preview.time)
    const slot = resolved.slots[index]
    return { index, local, slot }
  })() : null

  const currentSlot = current?.slot
  const mediaKey = currentSlot?.slot.media?.assetKey
  const isImage = currentSlot?.mediaKind === 'image'
  const imageUrl = isImage && mediaKey ? `${proxyUrls[mediaKey] ?? ''}`.replace('proxy.mp4', 'thumb.jpg') : null
  const proxyReady = mediaKey ? slotMedia[mediaKey]?.proxyStatus === 'ready' : false

  const texts = useMemo(() => {
    if (!resolved || !currentSlot) {
      return { mainTitle: resolved?.mainTitle ?? '', rankNumber: '', itemTitle: '', itemSubtitle: '' }
    }
    return elementTexts(
      resolved.mainTitle,
      currentSlot.rankText,
      currentSlot.slot.title,
      currentSlot.slot.subtitle
    )
  }, [resolved, currentSlot])

  const spec = useOverlaySpec(resolved?.design ?? (instance?.design as never), texts, [resolved, currentSlot])

  if (!instance || !resolved) {
    return <div className="center-fill">Nothing to preview.</div>
  }

  const design = resolved.design
  const vb = design.videoBox.rect
  const fit = currentSlot?.fit ?? 'fill'
  const crop = currentSlot?.crop ?? { x: 0.5, y: 0.5 }
  const objectPosition = `${(crop.x * 100).toFixed(1)}% ${(crop.y * 100).toFixed(1)}%`

  const seekFromEvent = (e: React.MouseEvent<HTMLDivElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
    engineRef.current?.seek(ratio * resolved.totalDuration)
  }

  return (
    <>
      <div className="stage-area" style={{ flex: 1, minHeight: 0 }}>
        <Stage
          design={design}
          interactive={false}
          showGuides={false}
          opacity={preview.mode === 'full' ? preview.fadeOpacity : 1}
        >
          <div className="video-layer" style={{ position: 'absolute', inset: 0 }}>
            <div
              style={{
                position: 'absolute',
                left: vb.x,
                top: vb.y,
                width: vb.width,
                height: vb.height,
                overflow: 'hidden',
                background: '#000'
              }}
            >
              <video
                ref={videoARef}
                playsInline
                preload="auto"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: fit === 'fill' ? 'cover' : 'contain',
                  objectPosition,
                  display: isImage ? 'none' : 'block'
                }}
              />
              <video
                ref={videoBRef}
                playsInline
                preload="auto"
                style={{ display: 'none', width: '100%', height: '100%', objectFit: fit === 'fill' ? 'cover' : 'contain', objectPosition }}
              />
              {isImage && imageUrl ? (
                <img
                  ref={imgRef}
                  src={imageUrl}
                  alt=""
                  style={{ width: '100%', height: '100%', objectFit: fit === 'fill' ? 'cover' : 'contain', objectPosition }}
                />
              ) : null}
              {!currentSlot?.slot.media && (
                <div className="hint-empty">
                  <div style={{ fontSize: 34, color: '#ffd60a' }}>{currentSlot?.rankText}</div>
                  <div>Empty slot — add a video to see it here.</div>
                </div>
              )}
              {currentSlot?.slot.media && !isImage && !proxyReady && (
                <div className="hint-empty">
                  <div className="spinner" />
                  <div>Preparing preview…</div>
                  <div style={{ fontSize: 11 }}>The export is unaffected.</div>
                </div>
              )}
            </div>
            {spec && <OverlayStage spec={spec} />}
          </div>
        </Stage>
      </div>

      <div className="transport">
        <div className="row" style={{ gap: 8 }}>
          <Button
            size="sm"
            active={preview.mode === 'item'}
            onClick={() => usePreviewStore.getState().setMode('item')}
          >
            Item
          </Button>
          <Button
            size="sm"
            active={preview.mode === 'full'}
            onClick={() => usePreviewStore.getState().setMode('full')}
          >
            Full
          </Button>
          <div style={{ flex: 1 }} />
          <span className="timecode">
            {formatClock(preview.time)} / {formatClock(resolved.totalDuration)}
          </span>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <IconButton
            title="Previous item"
            onClick={() => {
              const idx = Math.max(0, (current?.index ?? 0) - 1)
              selectSlot(instance.slots[idx]?.id ?? null)
              engineRef.current?.seekSlot(idx)
            }}
          >
            ⏮
          </IconButton>
          <IconButton
            title={preview.playing ? 'Pause (Space)' : 'Play (Space)'}
            onClick={() => {
              engineRef.current?.toggle()
            }}
          >
            {preview.playing ? '⏸' : '▶'}
          </IconButton>
          <IconButton
            title="Next item"
            onClick={() => {
              const idx = Math.min(resolved.slots.length - 1, (current?.index ?? 0) + 1)
              selectSlot(instance.slots[idx]?.id ?? null)
              engineRef.current?.seekSlot(idx)
            }}
          >
            ⏭
          </IconButton>
        </div>
        <div className="timeline" onMouseDown={seekFromEvent}>
          {resolved.slots.map((slot, index) => {
            const left = (slot.start / Math.max(0.001, resolved.totalDuration)) * 100
            const width = (slot.effectiveDuration / Math.max(0.001, resolved.totalDuration)) * 100
            return (
              <div
                key={slot.slot.id}
                className={`seg ${index === current?.index ? 'active' : ''}`}
                style={{ left: `${left}%`, width: `${width}%` }}
                title={`${slot.rankText} · ${formatTimecode(slot.effectiveDuration)}`}
              >
                {slot.rankText}
              </div>
            )
          })}
          <div
            className="playhead"
            style={{ left: `${(preview.time / Math.max(0.001, resolved.totalDuration)) * 100}%` }}
          />
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="faint" style={{ fontSize: 11 }}>
            {currentSlot?.slot.title || `Slot ${(current?.index ?? 0) + 1}`}
            {currentSlot?.shortened ? ' · shortened to fit the clip' : ''}
          </span>
          <span className="faint" style={{ fontSize: 11 }}>
            {preview.mode === 'item' ? 'Loops the selected item' : 'Full timeline'}
          </span>
        </div>
      </div>
      <audio ref={musicRef} style={{ display: 'none' }} />
    </>
  )
}
