import type { ChangeEvent, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'

export function Button(props: {
  children: ReactNode
  onClick?: () => void
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
  disabled?: boolean
  active?: boolean
  title?: string
  className?: string
  type?: 'button' | 'submit'
}): React.JSX.Element {
  const classes = [
    'btn',
    props.variant && props.variant !== 'default' ? props.variant : '',
    props.size === 'sm' ? 'sm' : '',
    props.active ? 'active' : '',
    props.className ?? ''
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <button
      type={props.type ?? 'button'}
      className={classes}
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title}
    >
      {props.children}
    </button>
  )
}

export function IconButton(props: {
  children: ReactNode
  onClick?: () => void
  title: string
  disabled?: boolean
  active?: boolean
  variant?: 'default' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
}): React.JSX.Element {
  return (
    <button
      type="button"
      title={props.title}
      aria-label={props.title}
      className={[
        'btn',
        'icon',
        props.size === 'sm' ? 'sm' : '',
        props.active ? 'active' : '',
        props.variant && props.variant !== 'default' ? props.variant : 'ghost'
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={props.onClick}
      disabled={props.disabled}
    >
      {props.children}
    </button>
  )
}

export function Field(props: { label: string; children: ReactNode; hint?: ReactNode }): React.JSX.Element {
  return (
    <div className="field">
      <label>{props.label}</label>
      {props.children}
      {props.hint ? <div className="hint">{props.hint}</div> : null}
    </div>
  )
}

/** Text input that keeps local state while typing and commits on blur/Enter. */
export function TextInput(props: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  dir?: 'auto' | 'ltr' | 'rtl'
  disabled?: boolean
  multiline?: boolean
  rows?: number
  maxLength?: number
  selectOnFocus?: boolean
}): React.JSX.Element {
  const [draft, setDraft] = useState(props.value)
  const focused = useRef(false)

  useEffect(() => {
    if (!focused.current) setDraft(props.value)
  }, [props.value])

  const commit = (value: string): void => {
    if (value !== props.value) props.onChange(value)
  }

  if (props.multiline) {
    return (
      <textarea
        className="textarea"
        dir={props.dir ?? 'auto'}
        value={draft}
        rows={props.rows ?? 2}
        placeholder={props.placeholder}
        disabled={props.disabled}
        maxLength={props.maxLength}
        onFocus={() => {
          focused.current = true
        }}
        onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
          setDraft(e.target.value)
          props.onChange(e.target.value)
        }}
        onBlur={() => {
          focused.current = false
          commit(draft)
        }}
      />
    )
  }
  return (
    <input
      type="text"
      className="input"
      dir={props.dir ?? 'auto'}
      value={draft}
      placeholder={props.placeholder}
      disabled={props.disabled}
      maxLength={props.maxLength}
      onFocus={(e) => {
        focused.current = true
        if (props.selectOnFocus) e.currentTarget.select()
      }}
      onChange={(e) => {
        setDraft(e.target.value)
        props.onChange(e.target.value)
      }}
      onBlur={() => {
        focused.current = false
        commit(draft)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
      }}
    />
  )
}

/** Number input with clamping, commit-on-blur semantics and optional live updates. */
export function NumberInput(props: {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  placeholder?: string
  suffix?: string
}): React.JSX.Element {
  const [draft, setDraft] = useState(String(props.value))
  const focused = useRef(false)

  useEffect(() => {
    if (!focused.current) setDraft(format(props.value))
  }, [props.value])

  const clamp = (n: number): number => {
    let v = n
    if (props.min !== undefined) v = Math.max(props.min, v)
    if (props.max !== undefined) v = Math.min(props.max, v)
    return v
  }

  return (
    <div className="row">
      <input
        type="number"
        className="input"
        value={draft}
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        placeholder={props.placeholder}
        disabled={props.disabled}
        onFocus={() => {
          focused.current = true
        }}
        onChange={(e) => {
          setDraft(e.target.value)
          const parsed = Number(e.target.value)
          if (Number.isFinite(parsed)) props.onChange(clamp(parsed))
        }}
        onBlur={() => {
          focused.current = false
          const parsed = Number(draft)
          if (!Number.isFinite(parsed)) {
            setDraft(format(props.value))
            return
          }
          const next = clamp(parsed)
          setDraft(format(next))
          if (next !== props.value) props.onChange(next)
        }}
      />
      {props.suffix ? <span className="faint">{props.suffix}</span> : null}
    </div>
  )
}

function format(n: number): string {
  if (!Number.isFinite(n)) return ''
  return String(Math.round(n * 1000) / 1000)
}

export function Select<T extends string | number>(props: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  disabled?: boolean
}): React.JSX.Element {
  return (
    <select
      className="select"
      value={String(props.value)}
      disabled={props.disabled}
      onChange={(e) => {
        const raw = e.target.value
        const match = props.options.find((o) => String(o.value) === raw)
        if (match) props.onChange(match.value)
      }}
    >
      {props.options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Checkbox(props: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: ReactNode
  disabled?: boolean
}): React.JSX.Element {
  return (
    <label className="checkbox">
      <input
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span>{props.label}</span>
    </label>
  )
}

export function Slider(props: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
  disabled?: boolean
}): React.JSX.Element {
  return (
    <input
      className="range"
      type="range"
      value={props.value}
      min={props.min}
      max={props.max}
      step={props.step ?? 0.01}
      disabled={props.disabled}
      onChange={(e) => props.onChange(Number(e.target.value))}
    />
  )
}

export function ColorInput(props: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}): React.JSX.Element {
  const hex = props.value.length >= 7 ? props.value.slice(0, 7) : '#ffffff'
  const alpha = props.value.length === 9 ? props.value.slice(7, 9) : 'FF'
  return (
    <div className="row">
      <input
        type="color"
        value={hex}
        disabled={props.disabled}
        style={{ width: 38, height: 30, background: 'transparent', border: '1px solid #2c2c46', borderRadius: 6 }}
        onChange={(e) => props.onChange(`${e.target.value}${alpha === 'FF' ? '' : alpha}`.toUpperCase())}
      />
      <input
        className="input"
        value={props.value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.value)}
        style={{ flex: 1 }}
      />
    </div>
  )
}

export function Tabs(props: {
  tabs: { id: string; label: string }[]
  active: string
  onChange: (id: string) => void
}): React.JSX.Element {
  return (
    <div className="tabs">
      {props.tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`tab ${props.active === t.id ? 'active' : ''}`}
          onClick={() => props.onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Pill(props: {
  children: ReactNode
  kind?: 'default' | 'good' | 'warn' | 'bad' | 'accent'
}): React.JSX.Element {
  return <span className={`pill ${props.kind ?? ''}`}>{props.children}</span>
}

export function Modal(props: {
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  onClose?: () => void
  wide?: boolean
  closable?: boolean
}): React.JSX.Element {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && props.closable !== false) props.onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [props])
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && props.closable !== false) props.onClose?.()
      }}
    >
      <div className={`modal ${props.wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{props.title}</h3>
          {props.closable !== false && props.onClose ? (
            <IconButton title="Close" onClick={props.onClose}>
              ✕
            </IconButton>
          ) : null}
        </div>
        <div className="modal-body">{props.children}</div>
        {props.footer ? <div className="modal-foot">{props.footer}</div> : null}
      </div>
    </div>
  )
}

export function Spinner({ label }: { label?: string }): React.JSX.Element {
  return (
    <span className="row faint">
      <span className="spinner" />
      {label ? <span>{label}</span> : null}
    </span>
  )
}
