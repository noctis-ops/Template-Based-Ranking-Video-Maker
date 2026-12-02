import type { ResolvedVideo } from '@shared/resolve'
import { useVideoStore } from '../../stores/videoStore'
import { useAppStore } from '../../stores/appStore'
import { Button, Checkbox, Field, NumberInput, Select, Slider, TextInput } from '../../components/ui/primitives'
import { api } from '../../lib/api'
import { useState } from 'react'

export function VideoSettings({ resolved }: { resolved: ResolvedVideo | null }): React.JSX.Element {
  const store = useVideoStore()
  const instance = store.instance
  const toast = useAppStore((s) => s.toast)
  const [musicPath, setMusicPath] = useState<string | null>(null)
  if (!instance) return <div />
  const design = instance.design
  const overrides = instance.overrides
  const direction = overrides.ranking.direction ?? design.ranking.direction
  const startNumber = overrides.ranking.startNumber !== undefined ? overrides.ranking.startNumber : design.ranking.startNumber
  const numerals = overrides.ranking.numerals ?? design.ranking.numerals
  const transitionType = overrides.transition.type ?? design.transition.type

  const importMusic = async (): Promise<void> => {
    const res = await api.media.importDialog()
    if (!res.ok) {
      toast({ kind: 'error', message: res.error?.message ?? 'Import failed.' })
      return
    }
    const asset = res.data?.assets[0]
    if (!asset) {
      if (res.data?.rejected.length) toast({ kind: 'error', message: res.data.rejected[0].message })
      return
    }
    setMusicPath(asset.sourcePath)
    store.mutate((draft) => {
      draft.overrides.music = { mode: 'custom', file: asset.sourcePath, volume: overrides.music.volume ?? 0.25, loop: true }
    }, 'Set music')
  }

  return (
    <div>
      <Field label="Video name">
        <TextInput
          value={instance.name}
          onChange={(name) => {
            store.mutate((draft) => {
              draft.name = name
            }, 'Rename video', 'video-name')
          }}
        />
      </Field>
      <Field label="Main title" hint="Shown on every item (Main Title element).">
        <TextInput
          value={instance.mainTitle}
          multiline
          rows={2}
          dir="auto"
          onChange={(mainTitle) => store.mutate((draft) => {
            draft.mainTitle = mainTitle
          }, 'Edit main title', 'main-title')}
        />
      </Field>

      <div className="divider" />
      <div className="field-label">Ranking (overrides this video)</div>
      <Field label="Direction">
        <Select
          value={direction}
          onChange={(value) => store.mutate((draft) => {
            draft.overrides.ranking.direction = value as never
          }, 'Ranking direction')}
          options={[
            { value: 'countdown', label: 'Countdown (N → 1)' },
            { value: 'ascending', label: 'Ascending (1 → N)' }
          ]}
        />
      </Field>
      <div className="grid-2">
        <Field label="Start number" hint="0 = automatic">
          <NumberInput
            value={startNumber ?? 0}
            onChange={(n) => store.mutate((draft) => {
              draft.overrides.ranking.startNumber = n === 0 ? null : n
            }, 'Start number', 'start-num')}
          />
        </Field>
        <Field label="Numerals">
          <Select
            value={numerals}
            onChange={(value) => store.mutate((draft) => {
              draft.overrides.ranking.numerals = value as never
            }, 'Numerals')}
            options={[
              { value: 'latin', label: 'Latin' },
              { value: 'arabic-indic', label: 'Arabic-Indic' }
            ]}
          />
        </Field>
      </div>

      <div className="divider" />
      <Field label="Transition override" hint="Template default is applied when “Inherit”.">
        <Select
          value={transitionType === design.transition.type && !overrides.transition.type ? 'inherit' : (overrides.transition.type ?? design.transition.type)}
          onChange={(value) => store.mutate((draft) => {
            draft.overrides.transition.type = value === 'inherit' ? undefined : (value as 'cut' | 'fade')
          }, 'Transition override')}
          options={[
            { value: 'inherit', label: `Inherit (${design.transition.type})` },
            { value: 'cut', label: 'Cut' },
            { value: 'fade', label: 'Fade' }
          ]}
        />
      </Field>
      {overrides.transition.type === 'fade' && (
        <Field label={`Fade duration ${(overrides.transition.duration ?? design.transition.duration).toFixed(2)}s`}>
          <Slider
            value={overrides.transition.duration ?? design.transition.duration}
            min={0.1}
            max={1}
            step={0.05}
            onChange={(duration) => store.mutate((draft) => {
              draft.overrides.transition.duration = duration
            }, 'Fade duration', 'fade-dur')}
          />
        </Field>
      )}

      <div className="divider" />
      <div className="field-label">Music</div>
      <Field label="Source">
        <Select
          value={overrides.music.mode}
          onChange={(mode) => store.mutate((draft) => {
            draft.overrides.music = mode === 'template' ? { mode: 'template' } : mode === 'none' ? { mode: 'none' } : { mode: 'custom', file: draft.overrides.music.file, volume: overrides.music.volume ?? 0.25, loop: true }
          }, 'Music source')}
          options={[
            { value: 'template', label: design.audio.music.file ? 'Use template music' : 'Use template music (none set)' },
            { value: 'none', label: 'No music' },
            { value: 'custom', label: 'Custom file' }
          ]}
        />
      </Field>
      {overrides.music.mode === 'custom' && (
        <>
          <div className="row">
            <span className="faint mono" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {(overrides.music.file ?? musicPath ?? 'No file').split(/[\\/]/).pop()}
            </span>
            <Button size="sm" onClick={() => void importMusic()}>
              Choose…
            </Button>
          </div>
          <Field label={`Music volume ${(overrides.music.volume ?? 0.25).toFixed(2)}`}>
            <Slider
              value={overrides.music.volume ?? 0.25}
              min={0}
              max={1}
              step={0.01}
              onChange={(volume) => store.mutate((draft) => {
                if (draft.overrides.music.mode === 'custom') draft.overrides.music.volume = volume
              }, 'Music volume', 'music-vol')}
            />
          </Field>
          <Checkbox
            checked={overrides.music.loop ?? true}
            label="Loop music"
            onChange={(loop) => store.mutate((draft) => {
              if (draft.overrides.music.mode === 'custom') draft.overrides.music.loop = loop
            }, 'Toggle music loop')}
          />
        </>
      )}

      <div className="divider" />
      <div className="field-label">Original clip audio (this video)</div>
      <Checkbox
        checked={overrides.originalAudio.keep ?? design.audio.keepOriginal}
        label="Keep original audio"
        onChange={(keep) => store.mutate((draft) => {
          draft.overrides.originalAudio.keep = keep
        }, 'Original audio')}
      />
      <Field label={`Original volume ${(overrides.originalAudio.volume ?? design.audio.originalVolume).toFixed(2)}x`}>
        <Slider
          value={overrides.originalAudio.volume ?? design.audio.originalVolume}
          min={0}
          max={2}
          step={0.05}
          onChange={(volume) => store.mutate((draft) => {
            draft.overrides.originalAudio.volume = volume
          }, 'Original volume', 'orig-vol')}
        />
      </Field>

      <div className="divider" />
      <div className="field-label">Template</div>
      <div className="hint">
        Design: <strong>{instance.source.templateName}</strong>
        <br />
        The design is read-only inside a video. Edit the template and use “Update design” to apply it.
      </div>
      {resolved && (
        <div className="hint">
          Total duration {resolved.totalDuration.toFixed(2)}s · {resolved.slots.length} items ·{' '}
          {resolved.canvas.width}×{resolved.canvas.height} @ {resolved.canvas.fps}fps
        </div>
      )}
    </div>
  )
}
