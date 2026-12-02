import type { ElementKey } from '@shared/schema'
import { SELECTABLE_FAMILIES } from '@shared/fonts'
import { useTemplateStore } from '../../../stores/templateStore'
import { Button, Checkbox, ColorInput, Field, NumberInput, Select, TextInput } from '../../../components/ui/primitives'
import { api } from '../../../lib/api'
import { useAppStore } from '../../../stores/appStore'

const KEYS: ElementKey[] = ['mainTitle', 'rankNumber', 'itemTitle', 'itemSubtitle']
const LABELS: Record<ElementKey, string> = {
  mainTitle: 'Main Title',
  rankNumber: 'Rank Number',
  itemTitle: 'Item Title',
  itemSubtitle: 'Subtitle'
}

export function isElementKey(section: string): section is ElementKey {
  return (KEYS as string[]).includes(section)
}

export function TextProperties({ elementKey }: { elementKey: ElementKey }): React.JSX.Element {
  const template = useTemplateStore((s) => s.template)
  const updateElement = useTemplateStore((s) => s.updateElement)
  const updateStyle = useTemplateStore((s) => s.updateStyle)
  const toast = useAppStore((s) => s.toast)
  if (!template) return <div />
  const el = template.elements[elementKey]
  const style = el.style
  const rect = el.rect
  const label = LABELS[elementKey]

  const importFont = async (): Promise<void> => {
    const res = await api.templates.importAsset(template.id, 'font')
    if (!res.ok) {
      toast({ kind: 'error', message: 'Font import failed.' })
      return
    }
    if (res.data) {
      toast({
        kind: 'success',
        message: `Font imported. Choose "${res.data.relativePath.split('/').pop()?.replace(/\.\w+$/, '')}" in the font list (reopen the editor to refresh).`
      })
    }
  }

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
        <strong>{label}</strong>
        <Checkbox
          checked={el.enabled}
          label="Enabled"
          onChange={(enabled) => updateElement(elementKey, { enabled }, `Toggle ${label}`)}
        />
      </div>

      {elementKey === 'mainTitle' && (
        <Field label="Default text" hint="Used as the starting title of every new video.">
          <TextInput
            value={el.text}
            multiline
            rows={2}
            onChange={(text) => updateElement(elementKey, { text }, 'Edit title', `text-${elementKey}`)}
          />
        </Field>
      )}

      <Field label="Position & size (canvas px)">
        <div className="grid-2">
          <NumberInput value={rect.x} onChange={(x) => updateElement(elementKey, { rect: { ...rect, x } }, 'Move element', `rect-x-${elementKey}`)} suffix="X" />
          <NumberInput value={rect.y} onChange={(y) => updateElement(elementKey, { rect: { ...rect, y } }, 'Move element', `rect-y-${elementKey}`)} suffix="Y" />
          <NumberInput value={rect.width} min={1} onChange={(width) => updateElement(elementKey, { rect: { ...rect, width } }, 'Resize element', `rect-w-${elementKey}`)} suffix="W" />
          <NumberInput value={rect.height} min={1} onChange={(height) => updateElement(elementKey, { rect: { ...rect, height } }, 'Resize element', `rect-h-${elementKey}`)} suffix="H" />
        </div>
      </Field>

      <div className="divider" />

      <Field label="Font">
        <div className="row">
          <Select
            value={style.fontFamily}
            onChange={(fontFamily) => updateStyle(elementKey, { fontFamily }, 'Change font')}
            options={[...SELECTABLE_FAMILIES, 'Cairo', 'Inter']
              .filter((f, i, arr) => arr.indexOf(f) === i)
              .map((f) => ({ value: f, label: f }))}
          />
          <Button size="sm" onClick={() => void importFont()} title="Import a font file into this template">
            Import…
          </Button>
        </div>
      </Field>
      <div className="grid-2">
        <Field label="Size">
          <NumberInput
            value={style.fontSize}
            min={8}
            max={400}
            onChange={(fontSize) => updateStyle(elementKey, { fontSize }, 'Change font size', `fs-${elementKey}`)}
          />
        </Field>
        <Field label="Weight">
          <Select
            value={style.fontWeight}
            onChange={(fontWeight) => updateStyle(elementKey, { fontWeight }, 'Change weight')}
            options={[300, 400, 500, 600, 700, 800, 900].map((w) => ({ value: w, label: String(w) }))}
          />
        </Field>
      </div>
      <Field label="Color">
        <ColorInput value={style.color} onChange={(color) => updateStyle(elementKey, { color }, 'Change color', `color-${elementKey}`)} />
      </Field>
      <div className="grid-2">
        <Field label="Align">
          <Select
            value={style.align}
            onChange={(align) => updateStyle(elementKey, { align }, 'Change alignment')}
            options={[
              { value: 'left', label: 'Left' },
              { value: 'center', label: 'Center' },
              { value: 'right', label: 'Right' }
            ]}
          />
        </Field>
        <Field label="Vertical">
          <Select
            value={style.verticalAlign}
            onChange={(verticalAlign) => updateStyle(elementKey, { verticalAlign }, 'Change vertical align')}
            options={[
              { value: 'top', label: 'Top' },
              { value: 'middle', label: 'Middle' },
              { value: 'bottom', label: 'Bottom' }
            ]}
          />
        </Field>
      </div>
      <div className="grid-2">
        <Field label="Direction" hint="Auto follows the first strong character.">
          <Select
            value={style.direction}
            onChange={(direction) => updateStyle(elementKey, { direction }, 'Change direction')}
            options={[
              { value: 'auto', label: 'Auto (RTL/LTR)' },
              { value: 'ltr', label: 'LTR' },
              { value: 'rtl', label: 'RTL' }
            ]}
          />
        </Field>
        <Field label="Line height">
          <NumberInput
            value={style.lineHeight}
            min={0.7}
            max={2.5}
            step={0.05}
            onChange={(lineHeight) => updateStyle(elementKey, { lineHeight }, 'Change line height', `lh-${elementKey}`)}
          />
        </Field>
      </div>
      <div className="grid-2">
        <Field label="Letter spacing" hint="Ignored for Arabic text.">
          <NumberInput
            value={style.letterSpacing}
            min={-10}
            max={40}
            onChange={(letterSpacing) => updateStyle(elementKey, { letterSpacing }, 'Change letter spacing', `ls-${elementKey}`)}
          />
        </Field>
        <Field label="Uppercase" hint="Cased letters only.">
          <Checkbox
            checked={style.uppercase}
            label="UPPERCASE"
            onChange={(uppercase) => updateStyle(elementKey, { uppercase }, 'Toggle uppercase')}
          />
        </Field>
      </div>

      <div className="divider" />
      <Field label="Auto-fit">
        <div className="row">
          <Checkbox
            checked={el.autoFit.enabled}
            label="Shrink to fit"
            onChange={(enabled) => updateElement(elementKey, { autoFit: { ...el.autoFit, enabled } }, 'Toggle auto-fit')}
          />
          <NumberInput
            value={el.autoFit.minFontSize}
            min={8}
            max={style.fontSize}
            disabled={!el.autoFit.enabled}
            onChange={(minFontSize) => updateElement(elementKey, { autoFit: { ...el.autoFit, minFontSize } }, 'Change min font size', `af-${elementKey}`)}
            suffix="min"
          />
        </div>
      </Field>

      <div className="divider" />
      <Field label="Stroke">
        <div className="row">
          <Checkbox
            checked={Boolean(style.stroke)}
            label="Outline"
            onChange={(on) =>
              updateStyle(elementKey, { stroke: on ? { color: '#000000', width: 4 } : null }, 'Toggle stroke')
            }
          />
          {style.stroke && (
            <>
              <ColorInput value={style.stroke.color} onChange={(color) => updateStyle(elementKey, { stroke: { ...style.stroke!, color } }, 'Stroke color', `sc-${elementKey}`)} />
              <NumberInput
                value={style.stroke.width}
                min={0}
                max={40}
                onChange={(width) => updateStyle(elementKey, { stroke: { ...style.stroke!, width } }, 'Stroke width', `sw-${elementKey}`)}
              />
            </>
          )}
        </div>
      </Field>
      <Field label="Shadow">
        <div className="row">
          <Checkbox
            checked={Boolean(style.shadow)}
            label="Drop shadow"
            onChange={(on) =>
              updateStyle(
                elementKey,
                { shadow: on ? { color: '#000000CC', blur: 12, offsetX: 0, offsetY: 6 } : null },
                'Toggle shadow'
              )
            }
          />
          {style.shadow && (
            <ColorInput value={style.shadow.color} onChange={(color) => updateStyle(elementKey, { shadow: { ...style.shadow!, color } }, 'Shadow color', `shc-${elementKey}`)} />
          )}
        </div>
        {style.shadow && (
          <div className="grid-4 mt8">
            <NumberInput value={style.shadow.blur} min={0} max={80} onChange={(blur) => updateStyle(elementKey, { shadow: { ...style.shadow!, blur } }, 'Shadow blur', `shb-${elementKey}`)} />
            <NumberInput value={style.shadow.offsetX} min={-60} max={60} onChange={(offsetX) => updateStyle(elementKey, { shadow: { ...style.shadow!, offsetX } }, 'Shadow X', `shx-${elementKey}`)} />
            <NumberInput value={style.shadow.offsetY} min={-60} max={60} onChange={(offsetY) => updateStyle(elementKey, { shadow: { ...style.shadow!, offsetY } }, 'Shadow Y', `shy-${elementKey}`)} />
            <span className="faint" style={{ fontSize: 11 }}>blur / x / y</span>
          </div>
        )}
      </Field>
      <Field label="Background badge">
        <div className="row">
          <Checkbox
            checked={Boolean(style.background)}
            label="Badge"
            onChange={(on) =>
              updateStyle(
                elementKey,
                { background: on ? { color: '#00000099', paddingX: 16, paddingY: 8, radius: 8 } : null },
                'Toggle badge'
              )
            }
          />
          {style.background && (
            <ColorInput value={style.background.color} onChange={(color) => updateStyle(elementKey, { background: { ...style.background!, color } }, 'Badge color', `bc-${elementKey}`)} />
          )}
        </div>
        {style.background && (
          <div className="grid-4 mt8">
            <NumberInput value={style.background.paddingX} min={0} max={80} onChange={(paddingX) => updateStyle(elementKey, { background: { ...style.background!, paddingX } }, 'Badge padding', `bpx-${elementKey}`)} />
            <NumberInput value={style.background.paddingY} min={0} max={80} onChange={(paddingY) => updateStyle(elementKey, { background: { ...style.background!, paddingY } }, 'Badge padding', `bpy-${elementKey}`)} />
            <NumberInput value={style.background.radius} min={0} max={80} onChange={(radius) => updateStyle(elementKey, { background: { ...style.background!, radius } }, 'Badge radius', `br-${elementKey}`)} />
            <span className="faint" style={{ fontSize: 11 }}>pad X / Y / radius</span>
          </div>
        )}
      </Field>
    </div>
  )
}
