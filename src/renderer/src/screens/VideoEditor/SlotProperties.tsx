import { useVideoStore } from '../../stores/videoStore'
import { useMediaStore } from '../../stores/mediaStore'
import { Button, Checkbox, Field, NumberInput, Select, Slider, TextInput } from '../../components/ui/primitives'
import { formatDuration } from '../../lib/format'
import { MIN_SLOT_DURATION } from '@shared/timeline'

export function SlotProperties(props: { onImport: () => void }): React.JSX.Element {
  const store = useVideoStore()
  const instance = store.instance
  const media = useMediaStore((s) => s.assets)
  if (!instance) return <div />
  const index = instance.slots.findIndex((s) => s.id === store.selectedSlotId)
  const slot = instance.slots[index < 0 ? 0 : index]
  if (!slot) return <div className="empty">No slot selected.</div>
  const design = instance.design
  const facts = slot.media ? store.slotMedia[slot.media.assetKey] : undefined
  const asset = slot.media ? media[slot.media.assetKey] : null
  const isImage = slot.media?.kind === 'image'
  const available = isImage
    ? Number.POSITIVE_INFINITY
    : facts?.durationSec !== undefined
      ? Math.max(0, facts.durationSec - slot.trimStart)
      : undefined
  const requested = slot.duration ?? design.slots.defaultDuration
  const effective = available !== undefined ? Math.min(requested, available) : requested
  const shortened = available !== undefined && available < requested - 1 / design.canvas.fps

  return (
    <div>
      <div className="field-label">Slot #{index + 1}</div>
      {slot.media ? (
        <>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="mono wrap" title={slot.media.path}>
                {slot.media.path.split(/[\\/]/).pop()}
              </div>
              <div className="faint" style={{ fontSize: 11, marginTop: 3 }}>
                {facts?.kind === 'image' ? 'Image' : `${(facts?.durationSec ?? 0).toFixed(2)}s`}
                {asset ? ` · ${asset.width}×${asset.height}` : ''}
                {asset?.fps ? ` · ${asset.fps.toFixed(2)} fps` : ''}
                {asset?.hasAudio ? ' · audio' : ''}
                {asset?.isVfr ? ' · VFR' : ''}
              </div>
            </div>
            <Button size="sm" onClick={props.onImport} title="Replace with another file">
              Replace
            </Button>
            <Button size="sm" variant="ghost" onClick={() => store.clearSlotMedia(index)}>
              Remove
            </Button>
          </div>
          {facts?.status === 'missing' && (
            <div className="banner bad mt8" style={{ marginBottom: 0 }}>
              <div className="grow">This file is missing. Relink it to export.</div>
              <Button size="sm" onClick={props.onImport}>
                Relink
              </Button>
            </div>
          )}
          {asset && asset.warnings.length > 0 && (
            <div className="hint">{asset.warnings.join(' · ')}</div>
          )}
        </>
      ) : (
        <Button onClick={props.onImport}>Add media…</Button>
      )}

      <div className="divider" />
      <Field label="Title">
        <TextInput
          value={slot.title}
          multiline
          rows={2}
          dir="auto"
          onChange={(title) => store.setSlot(index, { title }, 'Edit slot title', `title-${slot.id}`)}
        />
      </Field>
      <Field label="Subtitle">
        <TextInput
          value={slot.subtitle}
          multiline
          rows={2}
          dir="auto"
          onChange={(subtitle) => store.setSlot(index, { subtitle }, 'Edit slot subtitle', `subtitle-${slot.id}`)}
        />
      </Field>
      <Field label="Rank label (overrides the number)">
        <TextInput
          value={slot.rankLabel ?? ''}
          placeholder={`Auto (${index + 1})`}
          dir="auto"
          onChange={(value) => store.setSlot(index, { rankLabel: value.trim() ? value : null }, 'Edit rank label', `rank-${slot.id}`)}
        />
      </Field>

      <div className="divider" />
      {!isImage && (
        <Field
          label="Trim start"
          hint={
            available !== undefined
              ? `Using ${slot.trimStart.toFixed(2)}s–${(slot.trimStart + effective).toFixed(2)}s of ${(facts?.durationSec ?? 0).toFixed(2)}s`
              : undefined
          }
        >
          <div className="row">
            <NumberInput
              value={slot.trimStart}
              min={0}
              max={Math.max(0, (facts?.durationSec ?? 0) - MIN_SLOT_DURATION)}
              step={0.1}
              onChange={(trimStart) => store.setSlot(index, { trimStart }, 'Trim start', `trim-${slot.id}`)}
            />
            <span className="faint">sec</span>
          </div>
        </Field>
      )}
      <Field label="Duration">
        <div className="row">
          <Checkbox
            checked={slot.duration === null}
            label="Auto"
            onChange={(auto) => store.setSlot(index, { duration: auto ? null : requested }, 'Slot duration')}
          />
          <NumberInput
            value={requested}
            min={MIN_SLOT_DURATION}
            max={available !== undefined && Number.isFinite(available) ? Math.max(MIN_SLOT_DURATION, available) : 60}
            step={0.1}
            disabled={slot.duration === null}
            onChange={(duration) => store.setSlot(index, { duration }, 'Slot duration', `dur-${slot.id}`)}
          />
          <span className="faint">sec</span>
        </div>
        <div className="hint">
          Effective: {formatDuration(effective)}
          {shortened ? ' · clip is shorter — slot set to the clip length' : ''}
        </div>
      </Field>

      <Field label="Fit">
        <Select
          value={slot.fit ?? 'inherit'}
          onChange={(value) => store.setSlot(index, { fit: value === 'inherit' ? null : (value as 'fill' | 'fit') }, 'Slot fit')}
          options={[
            { value: 'inherit', label: `Inherit (${design.videoBox.fit})` },
            { value: 'fill', label: 'Fill (crop)' },
            { value: 'fit', label: 'Fit (letterbox)' }
          ]}
        />
      </Field>
      <Field label={`Crop position X ${slot.crop.x.toFixed(2)} · Y ${slot.crop.y.toFixed(2)}`} hint="0 = left/top, 1 = right/bottom. Only used with Fill.">
        <Slider
          value={slot.crop.x}
          min={0}
          max={1}
          step={0.01}
          onChange={(x) => store.setSlot(index, { crop: { ...slot.crop, x } }, 'Crop X', `cropx-${slot.id}`)}
        />
        <Slider
          value={slot.crop.y}
          min={0}
          max={1}
          step={0.01}
          onChange={(y) => store.setSlot(index, { crop: { ...slot.crop, y } }, 'Crop Y', `cropy-${slot.id}`)}
        />
      </Field>

      <div className="divider" />
      <Field label="Original audio">
        <div className="row">
          <Select
            value={slot.audio.muted === null ? 'inherit' : slot.audio.muted ? 'mute' : 'keep'}
            onChange={(value) =>
              store.setSlot(
                index,
                { audio: { ...slot.audio, muted: value === 'inherit' ? null : value === 'mute' } },
                'Slot audio'
              )
            }
            options={[
              { value: 'inherit', label: `Inherit (${design.audio.keepOriginal ? 'keep' : 'mute'})` },
              { value: 'keep', label: 'Keep' },
              { value: 'mute', label: 'Mute' }
            ]}
          />
          <NumberInput
            value={slot.audio.volume ?? design.audio.originalVolume}
            min={0}
            max={2}
            step={0.05}
            onChange={(volume) => store.setSlot(index, { audio: { ...slot.audio, volume } }, 'Slot volume', `vol-${slot.id}`)}
          />
        </div>
      </Field>
      <Field label="Transition in">
        <Select
          value={slot.transitionIn}
          onChange={(transitionIn) => store.setSlot(index, { transitionIn: transitionIn as never }, 'Slot transition')}
          disabled={index === 0}
          options={[
            { value: 'inherit', label: 'Inherit' },
            { value: 'cut', label: 'Cut' },
            { value: 'fade', label: 'Fade' }
          ]}
        />
        <div className="hint">{index === 0 ? 'The first slot never fades in.' : 'Applies to the boundary before this slot.'}</div>
      </Field>
    </div>
  )
}
