import { useRef, useState } from 'react'
import { useVideoStore } from '../../stores/videoStore'
import { useMediaStore } from '../../stores/mediaStore'
import { formatDuration } from '../../lib/format'
import { Button, Pill } from '../../components/ui/primitives'

export function SlotList(props: {
  onImport: () => void
  onDropFiles: (files: File[], slotIndex?: number) => void
}): React.JSX.Element {
  const store = useVideoStore()
  const instance = store.instance
  const slotMedia = store.slotMedia
  const thumbs = useMediaStore((s) => s.thumbUrls)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const [dropActive, setDropActive] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  if (!instance) return <div />
  const ranking = instance.overrides.ranking
  const design = instance.design
  const direction = ranking.direction ?? design.ranking.direction
  const startNumber = ranking.startNumber !== undefined ? ranking.startNumber : design.ranking.startNumber
  const numerals = ranking.numerals ?? design.ranking.numerals
  const latin = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩']
  const count = instance.slots.length

  const rankFor = (index: number): string => {
    const slot = instance.slots[index]
    if (slot.rankLabel) return slot.rankLabel
    const n =
      direction === 'countdown'
        ? startNumber !== null
          ? startNumber - index
          : count - index
        : startNumber !== null
          ? startNumber + index
          : index + 1
    const digits = numerals === 'arabic-indic' ? String(Math.abs(n)).replace(/[0-9]/g, (d) => latin[Number(d)]) : String(Math.abs(n))
    return design.ranking.format.replace(/\{nn\}/g, digits.padStart(2, '0')).replace(/\{n\}/g, digits)
  }

  return (
    <div>
      <div className="slot-list" ref={listRef}>
        {instance.slots.map((slot, index) => {
          const facts = slot.media ? slotMedia[slot.media.assetKey] : undefined
          const kind = slot.media?.kind
          const available = kind === 'image' ? Number.POSITIVE_INFINITY : facts?.durationSec !== undefined ? Math.max(0, facts.durationSec - slot.trimStart) : undefined
          const requested = slot.duration ?? design.slots.defaultDuration
          const effective = available !== undefined ? Math.min(requested, available) : requested
          const shortened = available !== undefined && available < requested - 0.05
          const missing = facts?.status === 'missing'
          const failed = facts?.status === 'unreadable' || facts?.status === 'unsupported' || facts?.status === 'too_short'
          const thumb = slot.media ? thumbs[slot.media.assetKey] : null
          const active = store.selectedSlotId === slot.id
          return (
            <div
              key={slot.id}
              className={`slot-row ${active ? 'active' : ''} ${overIndex === index && dragIndex !== null ? 'dragover' : ''}`}
              draggable
              onDragStart={(e) => {
                setDragIndex(index)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/rvm-slot', String(index))
              }}
              onDragOver={(e) => {
                e.preventDefault()
                if (dragIndex !== null) setOverIndex(index)
              }}
              onDragLeave={() => setOverIndex((v) => (v === index ? null : v))}
              onDrop={(e) => {
                e.preventDefault()
                e.stopPropagation()
                const slotDrag = e.dataTransfer.getData('text/rvm-slot')
                if (slotDrag) {
                  const from = Number(slotDrag)
                  setDragIndex(null)
                  setOverIndex(null)
                  if (Number.isInteger(from) && from !== index) store.reorder(from, index)
                  return
                }
                const files = Array.from(e.dataTransfer.files ?? [])
                if (files.length) props.onDropFiles(files, index)
              }}
              onDragEnd={() => {
                setDragIndex(null)
                setOverIndex(null)
              }}
              onClick={() => store.selectSlot(slot.id)}
            >
              <span className="handle" title="Drag to reorder">
                ⠿
              </span>
              <span className="rank">{rankFor(index)}</span>
              <span className={`thumb ${missing ? 'missing' : ''}`}>
                {thumb ? <img src={thumb} alt="" /> : <span>{slot.media ? '…' : '+'}</span>}
                {missing && <span className="badge">⚠</span>}
                {failed && <span className="badge">✕</span>}
              </span>
              <div className="info">
                <div className="t">{slot.title || (slot.media ? '\u00a0' : 'Empty slot')}</div>
                <div className="d">
                  <span>{formatDuration(effective)}</span>
                  {shortened && <Pill kind="warn">shortened</Pill>}
                  {missing && <Pill kind="bad">missing</Pill>}
                </div>
              </div>
              <div className="row-actions">
                <button type="button" title="Move up" onClick={(e) => (e.stopPropagation(), store.moveSlot(index, -1))}>
                  ▲
                </button>
                <button type="button" title="Move down" onClick={(e) => (e.stopPropagation(), store.moveSlot(index, 1))}>
                  ▼
                </button>
                <button type="button" title="Remove slot" onClick={(e) => (e.stopPropagation(), store.removeSlot(index))}>
                  ✕
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <div className="row mt8" style={{ gap: 6 }}>
        <Button onClick={props.onImport} title="Import videos or images" disabled={instance.slots.length >= design.slots.maxCount && instance.slots.every((s) => s.media)}>
          + Add videos
        </Button>
        <Button onClick={() => store.reverse()} title="Reverse the running order">
          ⇅ Reverse
        </Button>
      </div>
      <div className="row mt8">
        <Button size="sm" onClick={() => store.addEmptySlot()} disabled={instance.slots.length >= design.slots.maxCount}>
          + Add empty slot
        </Button>
        <span className="faint" style={{ fontSize: 11 }}>
          {instance.slots.length} / {design.slots.maxCount} slots
        </span>
      </div>

      <div
        className={`drop-zone ${dropActive ? 'over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDropActive(true)
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDropActive(false)
          const files = Array.from(e.dataTransfer.files ?? [])
          if (files.length) props.onDropFiles(files)
        }}
        onClick={props.onImport}
      >
        Drop videos or images here
        <div style={{ fontSize: 11, marginTop: 4 }}>mp4 · mov · mkv · webm · avi · jpg · png · webp</div>
      </div>

      <div className="row mt8" style={{ justifyContent: 'space-between' }}>
        <span className="faint" style={{ fontSize: 11.5 }}>
          Total {formatDuration(useVideoStore.getState().resolved()?.totalDuration ?? 0)}
        </span>
        <span className="faint" style={{ fontSize: 11 }}>
          {design.canvas.width}×{design.canvas.height} · {design.canvas.fps} fps
        </span>
      </div>
    </div>
  )
}
