import { FPS_OPTIONS, RENDER_PRESETS, AUDIO_BITRATES } from '@shared/defaults'
import { useTemplateStore } from '../../../stores/templateStore'
import { Button, Checkbox, ColorInput, Field, NumberInput, Select, Slider, TextInput } from '../../../components/ui/primitives'
import { api } from '../../../lib/api'
import { useAppStore } from '../../../stores/appStore'
import type { ElementKey } from '@shared/schema'

export function CanvasProps(): React.JSX.Element {
  const template = useTemplateStore((s) => s.template)
  const update = useTemplateStore((s) => s.update)
  if (!template) return <div />
  return (
    <div>
      <Field label="Template name">
        <TextInput value={template.name} onChange={(name) => update({ name }, 'Rename template', 'name')} />
      </Field>
      <Field label="Description">
        <TextInput value={template.description ?? ''} onChange={(description) => update({ description }, 'Edit description', 'desc')} multiline rows={2} />
      </Field>
      <div className="divider" />
      <div className="grid-2">
        <Field label="Canvas width">
          <NumberInput
            value={template.canvas.width}
            min={360}
            max={2160}
            step={2}
            onChange={(width) => update({ canvas: { ...template.canvas, width: Math.round(width / 2) * 2 } }, 'Change canvas', 'canvas-w')}
          />
        </Field>
        <Field label="Canvas height">
          <NumberInput
            value={template.canvas.height}
            min={360}
            max={2160}
            step={2}
            onChange={(height) => update({ canvas: { ...template.canvas, height: Math.round(height / 2) * 2 } }, 'Change canvas', 'canvas-h')}
          />
        </Field>
      </div>
      <Field label="Frames per second">
        <Select
          value={template.canvas.fps}
          onChange={(fps) => update({ canvas: { ...template.canvas, fps } }, 'Change FPS')}
          options={FPS_OPTIONS.map((f) => ({ value: f, label: `${f} fps` }))}
        />
      </Field>
      <div className="hint">Tip: 9:16 vertical presets are 1080×1920 or 720×1280.</div>
    </div>
  )
}

export function BackgroundProps(): React.JSX.Element {
  const template = useTemplateStore((s) => s.template)
  const update = useTemplateStore((s) => s.update)
  const toast = useAppStore((s) => s.toast)
  if (!template) return <div />
  const bg = template.background
  const importImage = async (): Promise<void> => {
    const res = await api.templates.importAsset(template.id, 'background')
    if (res.ok && res.data) {
      update({ background: { ...bg, type: 'image', image: res.data.relativePath } }, 'Set background image')
      toast({ kind: 'success', message: 'Background image imported.' })
    } else if (!res.ok) toast({ kind: 'error', message: 'Image import failed.' })
  }
  return (
    <div>
      <Field label="Type">
        <Select
          value={bg.type}
          onChange={(type) => update({ background: { ...bg, type } }, 'Change background type')}
          options={[
            { value: 'color', label: 'Solid color' },
            { value: 'gradient', label: 'Gradient' },
            { value: 'image', label: 'Image' }
          ]}
        />
      </Field>
      <Field label="Base color">
        <ColorInput value={bg.color} onChange={(color) => update({ background: { ...bg, color } }, 'Change background color', 'bg-color')} />
      </Field>
      {bg.type === 'gradient' && (
        <>
          <div className="grid-2">
            <Field label="From">
              <ColorInput
                value={bg.gradient?.from ?? '#0B0B14'}
                onChange={(from) =>
                  update({ background: { ...bg, gradient: { from, to: bg.gradient?.to ?? '#2A1B4D', angle: bg.gradient?.angle ?? 180 } } }, 'Change gradient', 'grad-from')
                }
              />
            </Field>
            <Field label="To">
              <ColorInput
                value={bg.gradient?.to ?? '#2A1B4D'}
                onChange={(to) =>
                  update({ background: { ...bg, gradient: { from: bg.gradient?.from ?? '#0B0B14', to, angle: bg.gradient?.angle ?? 180 } } }, 'Change gradient', 'grad-to')
                }
              />
            </Field>
          </div>
          <Field label={`Angle ${bg.gradient?.angle ?? 180}°`}>
            <Slider
              value={bg.gradient?.angle ?? 180}
              min={0}
              max={360}
              step={1}
              onChange={(angle) =>
                update({ background: { ...bg, gradient: { from: bg.gradient?.from ?? '#0B0B14', to: bg.gradient?.to ?? '#2A1B4D', angle } } }, 'Change gradient angle', 'grad-angle')
              }
            />
          </Field>
        </>
      )}
      {bg.type === 'image' && (
        <>
          <Field label="Image">
            <div className="row">
              <span className="faint" style={{ flex: 1, fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {bg.image ?? 'No image selected'}
              </span>
              <Button size="sm" onClick={() => void importImage()}>
                Import…
              </Button>
            </div>
          </Field>
          <Field label="Image fit">
            <Select
              value={bg.imageFit}
              onChange={(imageFit) => update({ background: { ...bg, imageFit } }, 'Change image fit')}
              options={[
                { value: 'cover', label: 'Cover' },
                { value: 'contain', label: 'Contain' }
              ]}
            />
          </Field>
        </>
      )}
    </div>
  )
}

export function VideoBoxProps(): React.JSX.Element {
  const template = useTemplateStore((s) => s.template)
  const update = useTemplateStore((s) => s.update)
  if (!template) return <div />
  const vb = template.videoBox
  return (
    <div>
      <Field label="Position & size (canvas px)">
        <div className="grid-2">
          <NumberInput value={vb.rect.x} onChange={(x) => update({ videoBox: { ...vb, rect: { ...vb.rect, x } } }, 'Move video box', 'vb-x')} suffix="X" />
          <NumberInput value={vb.rect.y} onChange={(y) => update({ videoBox: { ...vb, rect: { ...vb.rect, y } } }, 'Move video box', 'vb-y')} suffix="Y" />
          <NumberInput value={vb.rect.width} min={1} onChange={(width) => update({ videoBox: { ...vb, rect: { ...vb.rect, width } } }, 'Resize video box', 'vb-w')} suffix="W" />
          <NumberInput value={vb.rect.height} min={1} onChange={(height) => update({ videoBox: { ...vb, rect: { ...vb.rect, height } } }, 'Resize video box', 'vb-h')} suffix="H" />
        </div>
      </Field>
      <Field label="Default fit" hint="Fill crops to the box, Fit shows the whole frame.">
        <Select
          value={vb.fit}
          onChange={(fit) => update({ videoBox: { ...vb, fit } }, 'Change fit')}
          options={[
            { value: 'fill', label: 'Fill (crop)' },
            { value: 'fit', label: 'Fit (letterbox)' }
          ]}
        />
      </Field>
      <Field label="Border">
        <div className="row">
          <Checkbox
            checked={Boolean(vb.border)}
            label="Border"
            onChange={(on) => update({ videoBox: { ...vb, border: on ? { width: 6, color: '#FFFFFF' } : null } }, 'Toggle border')}
          />
          {vb.border && (
            <>
              <ColorInput value={vb.border.color} onChange={(color) => update({ videoBox: { ...vb, border: { ...vb.border!, color } } }, 'Border color', 'vb-bc')} />
              <NumberInput value={vb.border.width} min={0} max={40} onChange={(width) => update({ videoBox: { ...vb, border: { ...vb.border!, width } } }, 'Border width', 'vb-bw')} />
            </>
          )}
        </div>
      </Field>
    </div>
  )
}

export function SlotsProps(): React.JSX.Element {
  const template = useTemplateStore((s) => s.template)
  const update = useTemplateStore((s) => s.update)
  if (!template) return <div />
  const slots = template.slots
  const ranking = template.ranking
  return (
    <div>
      <Field label="Slot limits">
        <div className="grid-2">
          <NumberInput value={slots.minCount} min={1} max={20} onChange={(minCount) => update({ slots: { ...slots, minCount } }, 'Change slot minimum', 'min-count')} suffix="min" />
          <NumberInput value={slots.maxCount} min={1} max={20} onChange={(maxCount) => update({ slots: { ...slots, maxCount } }, 'Change slot maximum', 'max-count')} suffix="max" />
          <NumberInput value={slots.defaultCount} min={1} max={20} onChange={(defaultCount) => update({ slots: { ...slots, defaultCount } }, 'Change default slot count', 'default-count')} suffix="default" />
          <NumberInput value={slots.defaultDuration} min={1} max={60} step={0.5} onChange={(defaultDuration) => update({ slots: { ...slots, defaultDuration } }, 'Change default duration', 'default-duration')} suffix="sec" />
        </div>
      </Field>
      <div className="divider" />
      <Field label="Ranking direction">
        <Select
          value={ranking.direction}
          onChange={(direction) => update({ ranking: { ...ranking, direction } }, 'Change ranking direction')}
          options={[
            { value: 'countdown', label: 'Countdown (N → 1)' },
            { value: 'ascending', label: 'Ascending (1 → N)' }
          ]}
        />
      </Field>
      <div className="grid-2">
        <Field label="Start number" hint="Blank = N or 1.">
          <NumberInput
            value={ranking.startNumber ?? 0}
            onChange={(n) => update({ ranking: { ...ranking, startNumber: n === 0 ? null : n } }, 'Change start number', 'start-number')}
          />
        </Field>
        <Field label="Numerals">
          <Select
            value={ranking.numerals}
            onChange={(numerals) => update({ ranking: { ...ranking, numerals } }, 'Change numerals')}
            options={[
              { value: 'latin', label: 'Latin (1, 2, 3)' },
              { value: 'arabic-indic', label: 'Arabic-Indic (١, ٢, ٣)' }
            ]}
          />
        </Field>
      </div>
      <Field label="Rank format" hint="Use {n} for 1 and {nn} for 01.">
        <TextInput value={ranking.format} onChange={(format) => update({ ranking: { ...ranking, format } }, 'Change rank format', 'rank-format')} />
      </Field>
    </div>
  )
}

export function TransitionProps(): React.JSX.Element {
  const template = useTemplateStore((s) => s.template)
  const update = useTemplateStore((s) => s.update)
  if (!template) return <div />
  const tr = template.transition
  return (
    <div>
      <Field label="Default transition" hint="Applied between slots unless overridden in the video.">
        <Select
          value={tr.type}
          onChange={(type) => update({ transition: { ...tr, type } }, 'Change transition')}
          options={[
            { value: 'cut', label: 'Cut' },
            { value: 'fade', label: 'Fade through black' }
          ]}
        />
      </Field>
      <Field label={`Duration ${tr.duration.toFixed(2)}s`} hint="Clamped to 40% of the shorter adjacent slot.">
        <Slider
          value={tr.duration}
          min={0.1}
          max={1}
          step={0.05}
          disabled={tr.type === 'cut'}
          onChange={(duration) => update({ transition: { ...tr, duration } }, 'Change transition duration', 'tr-duration')}
        />
      </Field>
    </div>
  )
}

export function AudioProps(): React.JSX.Element {
  const template = useTemplateStore((s) => s.template)
  const update = useTemplateStore((s) => s.update)
  const toast = useAppStore((s) => s.toast)
  if (!template) return <div />
  const audio = template.audio
  const music = audio.music
  const importMusic = async (): Promise<void> => {
    const res = await api.templates.importAsset(template.id, 'music')
    if (res.ok && res.data) {
      update({ audio: { ...audio, music: { ...music, file: res.data.relativePath } } }, 'Set music')
      toast({ kind: 'success', message: 'Music imported.' })
    } else if (!res.ok) toast({ kind: 'error', message: 'Music import failed.' })
  }
  return (
    <div>
      <Checkbox
        checked={audio.keepOriginal}
        label="Keep original clip audio"
        onChange={(keepOriginal) => update({ audio: { ...audio, keepOriginal } }, 'Toggle original audio')}
      />
      <Field label={`Original volume ${audio.originalVolume.toFixed(2)}x`}>
        <Slider
          value={audio.originalVolume}
          min={0}
          max={2}
          step={0.05}
          onChange={(originalVolume) => update({ audio: { ...audio, originalVolume } }, 'Change original volume', 'orig-vol')}
        />
      </Field>
      <div className="divider" />
      <Field label="Background music">
        <div className="row">
          <span className="faint" style={{ flex: 1, fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {music.file ?? 'No music'}
          </span>
          <Button size="sm" onClick={() => void importMusic()}>
            Import…
          </Button>
          {music.file && (
            <Button size="sm" variant="ghost" onClick={() => update({ audio: { ...audio, music: { ...music, file: null } } }, 'Remove music')}>
              Remove
            </Button>
          )}
        </div>
      </Field>
      <Field label={`Music volume ${music.volume.toFixed(2)}`}>
        <Slider value={music.volume} min={0} max={1} step={0.01} onChange={(volume) => update({ audio: { ...audio, music: { ...music, volume } } }, 'Change music volume', 'music-vol')} />
      </Field>
      <div className="grid-2">
        <Checkbox checked={music.loop} label="Loop music" onChange={(loop) => update({ audio: { ...audio, music: { ...music, loop } } }, 'Toggle loop')} />
        <Field label="Fade out (s)">
          <NumberInput value={music.fadeOutSec} min={0} max={10} step={0.5} onChange={(fadeOutSec) => update({ audio: { ...audio, music: { ...music, fadeOutSec } } }, 'Change fade out', 'fade-out')} />
        </Field>
      </div>
    </div>
  )
}

export function RenderProps(): React.JSX.Element {
  const template = useTemplateStore((s) => s.template)
  const update = useTemplateStore((s) => s.update)
  if (!template) return <div />
  const render = template.render
  return (
    <div>
      <Field label={`Quality (CRF ${render.crf})`} hint="Lower = better quality and bigger files (14–28).">
        <Slider value={render.crf} min={14} max={28} step={1} onChange={(crf) => update({ render: { ...render, crf } }, 'Change CRF', 'crf')} />
      </Field>
      <Field label="Encoder preset">
        <Select
          value={render.preset}
          onChange={(preset) => update({ render: { ...render, preset } }, 'Change preset')}
          options={RENDER_PRESETS.map((p) => ({ value: p, label: p }))}
        />
      </Field>
      <Field label="Audio bitrate">
        <Select
          value={render.audioBitrate}
          onChange={(audioBitrate) => update({ render: { ...render, audioBitrate } }, 'Change audio bitrate')}
          options={AUDIO_BITRATES.map((b) => ({ value: b, label: b }))}
        />
      </Field>
      <div className="hint">Output: H.264 High / yuv420p / AAC 48 kHz stereo, MP4 with faststart.</div>
    </div>
  )
}

export function DecorationsProps(): React.JSX.Element {
  const template = useTemplateStore((s) => s.template)
  const update = useTemplateStore((s) => s.update)
  const toast = useAppStore((s) => s.toast)
  const current = template

  function patchDeco(index: number, patch: Partial<NonNullable<typeof current>['decorations'][number]>): void {
    if (!current) return
    const next = current.decorations.map((d, i) => (i === index ? { ...d, ...patch } : d))
    update({ decorations: next }, 'Edit decoration', `deco-${index}`)
  }

  if (!template) return <div />
  const add = async (): Promise<void> => {
    if (template.decorations.length >= 5) {
      toast({ kind: 'warning', message: 'At most 5 decorations are supported.' })
      return
    }
    const res = await api.templates.importAsset(template.id, 'decoration')
    if (res.ok && res.data) {
      update(
        {
          decorations: [
            ...template.decorations,
            {
              id: `dec_${Date.now().toString(36)}`,
              type: 'image',
              file: res.data.relativePath,
              rect: { x: template.canvas.width - 200, y: 40, width: 160, height: 160 },
              opacity: 1
            }
          ]
        },
        'Add decoration'
      )
    } else if (!res.ok) toast({ kind: 'error', message: 'Image import failed.' })
  }
  return (
    <div>
      <Button onClick={() => void add()}>Add image…</Button>
      <div className="hint">Decorations are drawn above the video and below the text.</div>
      {template.decorations.map((deco, index) => (
        <div key={deco.id} style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--line-soft)' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="mono">{deco.file.split('/').pop()}</span>
            <Button
              size="sm"
              variant="danger"
              onClick={() =>
                update({ decorations: template.decorations.filter((d) => d.id !== deco.id) }, 'Remove decoration')
              }
            >
              Remove
            </Button>
          </div>
          <div className="grid-4 mt8">
            <NumberInput value={deco.rect.x} onChange={(x) => patchDeco(index, { rect: { ...deco.rect, x } })} suffix="X" />
            <NumberInput value={deco.rect.y} onChange={(y) => patchDeco(index, { rect: { ...deco.rect, y } })} suffix="Y" />
            <NumberInput value={deco.rect.width} min={1} onChange={(width) => patchDeco(index, { rect: { ...deco.rect, width } })} suffix="W" />
            <NumberInput value={deco.rect.height} min={1} onChange={(height) => patchDeco(index, { rect: { ...deco.rect, height } })} suffix="H" />
          </div>
          <Field label={`Opacity ${deco.opacity.toFixed(2)}`}>
            <Slider value={deco.opacity} min={0} max={1} step={0.01} onChange={(opacity) => patchDeco(index, { opacity })} />
          </Field>
        </div>
      ))}
    </div>
  )
}

export const ELEMENT_KEYS: ElementKey[] = ['mainTitle', 'rankNumber', 'itemTitle', 'itemSubtitle']
