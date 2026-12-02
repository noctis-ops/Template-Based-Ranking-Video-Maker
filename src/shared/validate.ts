import type { Issue, Template, TextElement, ElementKey } from './schema'
import { TemplateSchema, VideoInstanceSchema, COLOR_RE } from './schema'
import { MIN_SLOT_DURATION, TRANSITION_MAX_FRACTION, effectiveDuration } from './timeline'
import { resolveVideo } from './resolve'

export const STRUCTURE_KEYS: { key: string; label: string }[] = [
  { key: 'canvas', label: 'Canvas' },
  { key: 'background', label: 'Background' },
  { key: 'videoBox', label: 'Video Box' },
  { key: 'elements', label: 'Text Elements' },
  { key: 'ranking', label: 'Ranking configuration' },
  { key: 'slots', label: 'Slot configuration' },
  { key: 'transition', label: 'Transition configuration' },
  { key: 'audio', label: 'Audio configuration' },
  { key: 'render', label: 'Render settings' }
]

const ELEMENT_LABELS: Record<ElementKey, string> = {
  mainTitle: 'Main Title',
  rankNumber: 'Rank Number',
  itemTitle: 'Item Title',
  itemSubtitle: 'Subtitle'
}

export interface TemplateValidationOptions {
  /** available font families (bundled + imported) */
  fonts?: string[]
  /** resolves a template-relative asset path → true when the file exists */
  assetExists?: (relPath: string) => boolean
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function err(code: string, path: string, message: string): Issue {
  return { severity: 'error', code, path, message }
}
function warn(code: string, path: string, message: string): Issue {
  return { severity: 'warning', code, path, message }
}

export function isSafeRelativeAssetPath(p: string): boolean {
  if (!p) return false
  if (p.includes('\0')) return false
  if (/^[a-zA-Z]:[\\/]/.test(p)) return false
  if (p.startsWith('/') || p.startsWith('\\')) return false
  // stored asset ids always use forward slashes (they double as URL segments)
  if (p.includes('\\')) return false
  const parts = p.split('/')
  // `..` and `.` segments are always rejected — they can escape the asset root
  return !parts.includes('..') && !parts.includes('.')
}

function collectAssetPaths(t: Template): { path: string; label: string }[] {
  const out: { path: string; label: string }[] = []
  if (t.background.image) out.push({ path: t.background.image, label: 'Background image' })
  if (t.audio.music.file) out.push({ path: t.audio.music.file, label: 'Music' })
  for (const d of t.decorations) out.push({ path: d.file, label: `Decoration '${d.id}'` })
  return out
}

/** §11.2 — template rules. Returns errors + warnings (empty array = valid). */
export function validateTemplate(input: unknown, opts: TemplateValidationOptions = {}): Issue[] {
  const issues: Issue[] = []

  if (!isPlainObject(input)) {
    return [err('T_FORMAT', '', 'Template file is not a JSON object.')]
  }
  const version = input.schemaVersion
  if (version !== 1) {
    return [
      err(
        'T_SCHEMA',
        'schemaVersion',
        `Template format version ${String(version)} is not supported by this app.`
      )
    ]
  }

  for (const { key, label } of STRUCTURE_KEYS) {
    if (!(key in input)) issues.push(err('T_REQUIRED', key, `Template is missing ${label}.`))
  }
  if ('elements' in input) {
    const elements = input.elements
    if (!isPlainObject(elements)) {
      issues.push(err('T_REQUIRED', 'elements', 'Template is missing Text Elements.'))
    } else {
      for (const key of Object.keys(ELEMENT_LABELS) as ElementKey[]) {
        if (!(key in elements)) {
          issues.push(
            err('T_REQUIRED', `elements.${key}`, `Template is missing ${ELEMENT_LABELS[key]}.`)
          )
        }
      }
    }
  }

  const parsed = TemplateSchema.safeParse(input)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.join('.')
      const code = zodCodeToTemplateCode(path)
      issues.push(err(code, path, issue.message))
    }
    return issues
  }

  const t: Template = parsed.data
  const fontSet = opts.fonts ? new Set(opts.fonts) : null

  // T_ID
  if (!t.id.trim()) issues.push(err('T_ID', 'id', 'Template id must not be empty.'))
  if (!t.name.trim()) issues.push(err('T_ID', 'name', 'Template name must not be empty.'))
  const decoIds = new Set<string>()
  t.decorations.forEach((d, i) => {
    if (decoIds.has(d.id)) {
      issues.push(err('T_ID', `decorations.${i}.id`, `Duplicate decoration id '${d.id}'.`))
    }
    decoIds.add(d.id)
  })
  if (t.decorations.length > 5) {
    issues.push(err('T_ID', 'decorations', 'A template supports at most 5 decorations.'))
  }

  // T_CANVAS
  const { width, height, fps } = t.canvas
  if (!Number.isInteger(width) || width % 2 !== 0 || width < 360 || width > 2160) {
    issues.push(
      err('T_CANVAS', 'canvas.width', 'Canvas width must be an even number between 360 and 2160.')
    )
  }
  if (!Number.isInteger(height) || height % 2 !== 0 || height < 360 || height > 2160) {
    issues.push(
      err('T_CANVAS', 'canvas.height', 'Canvas height must be an even number between 360 and 2160.')
    )
  }
  if (![24, 25, 30, 60].includes(fps)) {
    issues.push(err('T_CANVAS', 'canvas.fps', 'Canvas FPS must be one of 24, 25, 30 or 60.'))
  }

  // T_SLOTS
  const s = t.slots
  if (!(s.minCount >= 1 && s.minCount <= s.defaultCount && s.defaultCount <= s.maxCount && s.maxCount <= 20)) {
    issues.push(
      err(
        'T_SLOTS',
        'slots',
        `Slot counts must satisfy 1 ≤ min ≤ default ≤ max ≤ 20 (min ${s.minCount}, default ${s.defaultCount}, max ${s.maxCount}).`
      )
    )
  }
  if (s.defaultDuration < 1 || s.defaultDuration > 60) {
    issues.push(
      err('T_SLOTS', 'slots.defaultDuration', 'Default slot duration must be between 1 and 60 seconds.')
    )
  }

  // T_VIDEOBOX
  const vb = t.videoBox.rect
  if (vb.width <= 0 || vb.height <= 0 || vb.x < 0 || vb.y < 0) {
    issues.push(err('T_VIDEOBOX', 'videoBox.rect', 'Video box must have positive size inside the canvas.'))
  } else if (
    vb.x + vb.width <= 0 ||
    vb.y + vb.height <= 0 ||
    vb.x >= t.canvas.width ||
    vb.y >= t.canvas.height
  ) {
    issues.push(err('T_VIDEOBOX', 'videoBox.rect', 'Video box is outside the canvas.'))
  } else if (vb.x + vb.width > t.canvas.width || vb.y + vb.height > t.canvas.height) {
    issues.push(
      warn('T_RECT_OUTSIDE', 'videoBox.rect', 'Video box extends outside the canvas and will be cropped.')
    )
  }
  if (t.videoBox.border && t.videoBox.border.width < 0) {
    issues.push(err('T_VIDEOBOX', 'videoBox.border.width', 'Border width must not be negative.'))
  }

  // T_TEXT
  for (const key of Object.keys(ELEMENT_LABELS) as ElementKey[]) {
    validateTextElement(t.elements[key], `elements.${key}`, ELEMENT_LABELS[key], t, issues, fontSet)
  }

  // Background
  const bg = t.background
  if (bg.type === 'gradient' && !bg.gradient) {
    issues.push(err('T_REQUIRED', 'background.gradient', 'Gradient background requires from/to colors.'))
  }
  if (bg.type === 'image' && !bg.image) {
    issues.push(err('T_REQUIRED', 'background.image', 'Image background requires an image asset.'))
  }
  for (const [path, color] of [
    ['background.color', bg.color],
    ['background.gradient.from', bg.gradient?.from],
    ['background.gradient.to', bg.gradient?.to]
  ] as const) {
    if (color !== undefined && !COLOR_RE.test(color)) {
      issues.push(err('T_TEXT', path, `Invalid color '${color}' (expected #RRGGBB or #RRGGBBAA).`))
    }
  }

  // T_RANKING
  const r = t.ranking
  if (!/\{n\}|\{nn\}/.test(r.format)) {
    issues.push(err('T_RANKING', 'ranking.format', 'Rank format must contain {n} or {nn}.'))
  }
  if (r.startNumber !== null && !Number.isInteger(r.startNumber)) {
    issues.push(err('T_RANKING', 'ranking.startNumber', 'Start number must be a whole number.'))
  }

  // T_TRANSITION (§15.4: 0.1–1s, and never more than 40% of the shortest slot)
  if (t.transition.duration < 0.1 || t.transition.duration > 1) {
    issues.push(err('T_TRANSITION', 'transition.duration', 'Transition duration must be between 0.1 and 1 second.'))
  }
  if (t.transition.type === 'fade' && t.transition.duration > t.slots.defaultDuration * TRANSITION_MAX_FRACTION + 1e-9) {
    issues.push(
      err(
        'T_TRANSITION',
        'transition.duration',
        `Fade duration (${t.transition.duration}s) must not exceed 40% of the default slot duration (${(
          t.slots.defaultDuration * TRANSITION_MAX_FRACTION
        ).toFixed(2)}s).`
      )
    )
  }

  // T_AUDIO
  if (t.audio.originalVolume < 0 || t.audio.originalVolume > 2) {
    issues.push(err('T_AUDIO', 'audio.originalVolume', 'Original audio volume must be between 0 and 2.'))
  }
  if (t.audio.music.volume < 0 || t.audio.music.volume > 1) {
    issues.push(err('T_AUDIO', 'audio.music.volume', 'Music volume must be between 0 and 1.'))
  }
  if (t.audio.music.fadeOutSec < 0) {
    issues.push(err('T_AUDIO', 'audio.music.fadeOutSec', 'Music fade-out must not be negative.'))
  }

  // T_RENDER
  if (t.render.crf < 14 || t.render.crf > 28) {
    issues.push(err('T_RENDER', 'render.crf', 'CRF must be between 14 and 28.'))
  }

  // T_ASSET_PATH + T_ASSET_MISSING
  for (const asset of collectAssetPaths(t)) {
    if (!isSafeRelativeAssetPath(asset.path)) {
      issues.push(
        err(
          'T_ASSET_PATH',
          'assets',
          `Asset path '${asset.path}' must be relative to the template (no drive letters and no '..').`
        )
      )
      continue
    }
    if (opts.assetExists && !opts.assetExists(asset.path)) {
      issues.push(warn('T_ASSET_MISSING', 'assets', `${asset.label} file is missing: ${asset.path}`))
    }
  }

  // T_FONT_MISSING
  if (fontSet) {
    for (const key of Object.keys(ELEMENT_LABELS) as ElementKey[]) {
      const family = t.elements[key].style.fontFamily
      if (family && !fontSet.has(family)) {
        issues.push(
          warn(
            'T_FONT_MISSING',
            `elements.${key}.style.fontFamily`,
            `Font '${family}' is not installed — a fallback font will be used.`
          )
        )
      }
    }
  }

  return dedupe(issues)
}

function validateTextElement(
  el: TextElement,
  path: string,
  label: string,
  t: Template,
  issues: Issue[],
  fontSet: Set<string> | null
): void {
  const st = el.style
  if (el.rect.width <= 0 || el.rect.height <= 0) {
    issues.push(err('T_TEXT', `${path}.rect`, `${label}: rectangle must have positive size.`))
  }
  if (
    el.rect.x + el.rect.width <= 0 ||
    el.rect.y + el.rect.height <= 0 ||
    el.rect.x >= t.canvas.width ||
    el.rect.y >= t.canvas.height
  ) {
    issues.push(err('T_TEXT', `${path}.rect`, `${label} is outside the canvas.`))
  } else if (
    el.rect.x < 0 ||
    el.rect.y < 0 ||
    el.rect.x + el.rect.width > t.canvas.width ||
    el.rect.y + el.rect.height > t.canvas.height
  ) {
    issues.push(warn('T_RECT_OUTSIDE', `${path}.rect`, `${label} extends outside the canvas.`))
  }
  if (!(st.fontSize >= 8 && st.fontSize <= 400)) {
    issues.push(err('T_TEXT', `${path}.style.fontSize`, `${label}: font size must be between 8 and 400.`))
  }
  if (!(st.fontWeight >= 100 && st.fontWeight <= 900)) {
    issues.push(err('T_TEXT', `${path}.style.fontWeight`, `${label}: font weight must be between 100 and 900.`))
  }
  if (el.autoFit.minFontSize > st.fontSize) {
    issues.push(
      err('T_TEXT', `${path}.autoFit.minFontSize`, `${label}: auto-fit minimum font size must not exceed the font size.`)
    )
  }
  if (st.stroke && st.stroke.width < 0) {
    issues.push(err('T_TEXT', `${path}.style.stroke.width`, `${label}: stroke width must not be negative.`))
  }
  if (st.background && (st.background.paddingX < 0 || st.background.paddingY < 0)) {
    issues.push(err('T_TEXT', `${path}.style.background`, `${label}: background padding must not be negative.`))
  }
  if (!(st.lineHeight > 0)) {
    issues.push(err('T_TEXT', `${path}.style.lineHeight`, `${label}: line height must be greater than 0.`))
  }
  if (fontSet && st.fontFamily && !fontSet.has(st.fontFamily)) {
    issues.push(
      warn(
        'T_FONT_MISSING',
        `${path}.style.fontFamily`,
        `Font '${st.fontFamily}' is not installed — a fallback font will be used.`
      )
    )
  }
}

function zodCodeToTemplateCode(path: string): string {
  if (path.startsWith('canvas')) return 'T_CANVAS'
  if (path.startsWith('videoBox')) return 'T_VIDEOBOX'
  if (path.startsWith('elements')) return 'T_TEXT'
  if (path.startsWith('ranking')) return 'T_RANKING'
  if (path.startsWith('transition')) return 'T_TRANSITION'
  if (path.startsWith('audio')) return 'T_AUDIO'
  if (path.startsWith('render')) return 'T_RENDER'
  if (path.startsWith('slots')) return 'T_SLOTS'
  if (path.startsWith('id') || path.startsWith('name') || path.startsWith('decorations')) return 'T_ID'
  return 'T_FORMAT'
}

function dedupe(issues: Issue[]): Issue[] {
  const seen = new Set<string>()
  const out: Issue[] = []
  for (const i of issues) {
    const k = `${i.code}|${i.path}|${i.message}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push(i)
  }
  return out
}

export function hasErrors(issues: Issue[]): boolean {
  return issues.some((i) => i.severity === 'error')
}

/* ------------------------------- Instance ------------------------------- */

export interface InstanceMediaInfo {
  status: 'ok' | 'missing' | 'unreadable' | 'unsupported' | 'too_short'
  durationSec?: number
  hasAudio?: boolean
  isHdr?: boolean
  proxyStatus?: 'pending' | 'ready' | 'failed'
  kind?: 'video' | 'image'
}

export interface InstanceValidationOptions extends TemplateValidationOptions {
  /** keyed by assetKey */
  media?: Record<string, InstanceMediaInfo>
  /** checks that an absolute media path still exists on disk */
  fileExists?: (absPath: string) => boolean
  /** background/preview rendering only (relaxes "empty slot") */
  forPreview?: boolean
}

/** §11.3 — instance rules. Errors block export; warnings require confirmation. */
export function validateInstance(input: unknown, opts: InstanceValidationOptions = {}): Issue[] {
  if (!isPlainObject(input)) return [err('I_FORMAT', '', 'Video file is not a JSON object.')]
  const designIssues = validateTemplate(input.design, opts).map((i) => ({
    ...i,
    path: i.path ? `design.${i.path}` : 'design',
    message: i.message
  }))
  const issues: Issue[] = [...designIssues]

  const parsed = VideoInstanceSchema.safeParse(input)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push(err('I_FORMAT', issue.path.join('.'), issue.message))
    }
    return dedupe(issues)
  }
  const instance = parsed.data
  const design = instance.design

  if (instance.slots.length < design.slots.minCount || instance.slots.length > design.slots.maxCount) {
    issues.push(
      err(
        'I_SLOT_COUNT',
        'slots',
        `This video has ${instance.slots.length} slots but the template allows ${design.slots.minCount}–${design.slots.maxCount}.`
      )
    )
  }

  const ids = new Set<string>()
  instance.slots.forEach((slot, index) => {
    const base = `slots.${index}`
    const label = `Slot #${index + 1}`
    if (ids.has(slot.id)) {
      issues.push({ ...err('I_SLOT_DUP', `${base}.id`, `Duplicate slot id '${slot.id}'.`), slotIndex: index })
    }
    ids.add(slot.id)

    if (!slot.media) {
      if (!opts.forPreview) {
        issues.push({ ...err('I_SLOT_EMPTY', base, `${label} is empty.`), slotIndex: index })
      }
      return
    }

    const info = opts.media?.[slot.media.assetKey]
    const status = info?.status
    const pathMissing =
      opts.fileExists && !opts.fileExists(slot.media.path) ? true : false

    if (policyStatus(status) === 'missing' || pathMissing) {
      issues.push({
        ...err('I_MEDIA_MISSING', base, `${label}: media file is missing. Use Relink to fix it.`),
        slotIndex: index
      })
      return
    }
    if (status === 'unreadable') {
      issues.push({ ...err('I_MEDIA_UNREADABLE', base, `${label}: media file cannot be read.`), slotIndex: index })
      return
    }
    if (status === 'unsupported') {
      issues.push({ ...err('I_MEDIA_UNSUPPORTED', base, `${label}: media format is not supported.`), slotIndex: index })
      return
    }
    if (status === 'too_short') {
      issues.push({ ...err('I_MEDIA_TOO_SHORT', base, `${label}: clip is shorter than 0.5 seconds.`), slotIndex: index })
      return
    }

    if (slot.trimStart < 0) {
      issues.push({ ...err('I_TRIM_RANGE', `${base}.trimStart`, `${label}: trim start must not be negative.`), slotIndex: index })
    }
    if (slot.duration !== null && slot.duration < MIN_SLOT_DURATION) {
      issues.push({
        ...err('I_DURATION_RANGE', `${base}.duration`, `${label}: duration must be at least 0.5 seconds.`),
        slotIndex: index
      })
    }
    if (slot.crop.x < 0 || slot.crop.x > 1 || slot.crop.y < 0 || slot.crop.y > 1) {
      issues.push({
        ...err('I_CROP_RANGE', `${base}.crop`, `${label}: crop must be within 0–1.`),
        slotIndex: index
      })
    }
    const available = info?.durationSec != null ? info.durationSec - slot.trimStart : null
    if (slot.media.kind === 'video' && available !== null && available < MIN_SLOT_DURATION) {
      issues.push({
        ...err(
          'I_TRIM_RANGE',
          `${base}.trimStart`,
          `${label}: only ${Math.max(0, available).toFixed(2)}s remain after trim start (minimum 0.5s).`
        ),
        slotIndex: index
      })
    }
    const eff = effectiveDuration(
      slot,
      design.slots.defaultDuration,
      design.canvas.fps,
      info?.durationSec ?? null,
      slot.media.kind
    )
    if (eff < MIN_SLOT_DURATION) {
      issues.push({
        ...err('I_DURATION_RANGE', `${base}.duration`, `${label}: effective duration is below 0.5 seconds.`),
        slotIndex: index
      })
    }

    // warnings
    if (info?.isHdr) {
      issues.push({
        ...warn('I_HDR', base, `${label}: HDR source — colors may look flat (no tone mapping in v1).`),
        slotIndex: index
      })
    }
    if (info?.proxyStatus === 'failed') {
      issues.push({
        ...warn('I_NO_PREVIEW', base, `${label}: preview is unavailable for this clip (export still works).`),
        slotIndex: index
      })
    }
  })

  // music
  const musicMode = instance.overrides.music.mode
  if (musicMode === 'none') {
    // nothing
  } else if (musicMode === 'custom') {
    const file = instance.overrides.music.file
    if (!file) {
      issues.push(warn('I_MUSIC_MISSING', 'overrides.music', 'Custom music is selected but no file is set.'))
    } else if (opts.fileExists && !opts.fileExists(file)) {
      issues.push(
        warn('I_MUSIC_MISSING', 'overrides.music', 'Music file is missing. Relink it or export without music.')
      )
    }
  } else if (design.audio.music.file) {
    if (!isSafeRelativeAssetPath(design.audio.music.file)) {
      issues.push(
        err('T_ASSET_PATH', 'design.audio.music.file', `Asset path '${design.audio.music.file}' must be relative to the template.`)
      )
    } else if (opts.assetExists && !opts.assetExists(design.audio.music.file)) {
      issues.push(warn('I_MUSIC_MISSING', 'design.audio.music.file', 'Template music file is missing.'))
    }
  }

  // total duration
  const mediaDurations: Record<string, { durationSec: number }> = {}
  for (const [key, info] of Object.entries(opts.media ?? {})) {
    if (info.durationSec != null) mediaDurations[key] = { durationSec: info.durationSec }
  }
  const resolved = resolveVideo(instance, mediaDurations)
  if (resolved.totalDuration > 180) {
    issues.push(
      warn('I_TOTAL_LONG', 'slots', `Total duration is ${resolved.totalDuration.toFixed(1)}s (over 3 minutes).`)
    )
  }

  return dedupe(issues)
}

function policyStatus(status: InstanceMediaInfo['status'] | undefined): string {
  return status ?? 'missing'
}

/** Short convenience for UI badges. */
export function summarizeIssues(issues: Issue[]): { errors: number; warnings: number } {
  return {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length
  }
}
