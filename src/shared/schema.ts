import { z } from 'zod'

/** px in canvas space */
export const RectSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number()
})
export type Rect = z.infer<typeof RectSchema>

export const COLOR_RE = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/
export const ColorSchema = z.string().regex(COLOR_RE, 'Color must be #RRGGBB or #RRGGBBAA')

export const TextStyleSchema = z.object({
  fontFamily: z.string().default('Inter'),
  fontSize: z.number().default(64),
  fontWeight: z.number().default(700),
  color: ColorSchema.default('#FFFFFF'),
  align: z.enum(['left', 'center', 'right']).default('center'),
  verticalAlign: z.enum(['top', 'middle', 'bottom']).default('middle'),
  direction: z.enum(['auto', 'ltr', 'rtl']).default('auto'),
  lineHeight: z.number().default(1.15),
  letterSpacing: z.number().default(0),
  uppercase: z.boolean().default(false),
  stroke: z.object({ color: ColorSchema, width: z.number() }).nullable().default(null),
  shadow: z
    .object({ color: ColorSchema, blur: z.number(), offsetX: z.number(), offsetY: z.number() })
    .nullable()
    .default(null),
  background: z
    .object({ color: ColorSchema, paddingX: z.number(), paddingY: z.number(), radius: z.number() })
    .nullable()
    .default(null)
})
export type TextStyle = z.infer<typeof TextStyleSchema>

export const AutoFitSchema = z.object({
  enabled: z.boolean().default(true),
  minFontSize: z.number().default(24)
})
export type AutoFit = z.infer<typeof AutoFitSchema>

export const TextElementSchema = z.object({
  enabled: z.boolean().default(true),
  text: z.string().default(''),
  rect: RectSchema,
  style: TextStyleSchema,
  autoFit: AutoFitSchema
})
export type TextElement = z.infer<typeof TextElementSchema>

export const ElementKeySchema = z.enum(['mainTitle', 'rankNumber', 'itemTitle', 'itemSubtitle'])
export type ElementKey = z.infer<typeof ElementKeySchema>

export const CanvasSchema = z.object({
  width: z.number(),
  height: z.number(),
  fps: z.union([z.literal(24), z.literal(25), z.literal(30), z.literal(60)]).default(30)
})
export type Canvas = z.infer<typeof CanvasSchema>

export const BackgroundSchema = z.object({
  type: z.enum(['color', 'gradient', 'image']).default('color'),
  color: ColorSchema.default('#0B0B14'),
  gradient: z
    .object({ from: ColorSchema, to: ColorSchema, angle: z.number() })
    .nullable()
    .default(null),
  image: z.string().nullable().default(null),
  imageFit: z.enum(['cover', 'contain']).default('cover')
})
export type Background = z.infer<typeof BackgroundSchema>

export const VideoBoxSchema = z.object({
  rect: RectSchema,
  fit: z.enum(['fill', 'fit']).default('fill'),
  border: z.object({ width: z.number(), color: ColorSchema }).nullable().default(null)
})
export type VideoBox = z.infer<typeof VideoBoxSchema>

export const DecorationSchema = z.object({
  id: z.string(),
  type: z.literal('image'),
  file: z.string(),
  rect: RectSchema,
  opacity: z.number().default(1)
})
export type Decoration = z.infer<typeof DecorationSchema>

export const RankingConfigSchema = z.object({
  direction: z.enum(['countdown', 'ascending']).default('countdown'),
  startNumber: z.number().int().nullable().default(null),
  format: z.string().default('#{n}'),
  numerals: z.enum(['latin', 'arabic-indic']).default('latin')
})
export type RankingConfig = z.infer<typeof RankingConfigSchema>

export const SlotLimitsSchema = z.object({
  minCount: z.number().int().default(1),
  maxCount: z.number().int().default(20),
  defaultCount: z.number().int().default(10),
  defaultDuration: z.number().default(5)
})
export type SlotLimits = z.infer<typeof SlotLimitsSchema>

export const TransitionSchema = z.object({
  type: z.enum(['cut', 'fade']).default('fade'),
  duration: z.number().default(0.25)
})
export type Transition = z.infer<typeof TransitionSchema>

export const AudioConfigSchema = z.object({
  keepOriginal: z.boolean().default(true),
  originalVolume: z.number().default(1),
  music: z.object({
    file: z.string().nullable().default(null),
    volume: z.number().default(0.25),
    loop: z.boolean().default(true),
    fadeOutSec: z.number().default(1.5)
  })
})
export type AudioConfig = z.infer<typeof AudioConfigSchema>

export const RenderConfigSchema = z.object({
  crf: z.number().default(18),
  preset: z.enum(['veryfast', 'fast', 'medium']).default('medium'),
  audioBitrate: z.enum(['128k', '192k', '256k']).default('192k')
})
export type RenderConfig = z.infer<typeof RenderConfigSchema>

/** DESIGN — fixed */
export const TemplateSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  canvas: CanvasSchema,
  background: BackgroundSchema,
  videoBox: VideoBoxSchema,
  elements: z.object({
    mainTitle: TextElementSchema,
    rankNumber: TextElementSchema,
    itemTitle: TextElementSchema,
    itemSubtitle: TextElementSchema
  }),
  decorations: z.array(DecorationSchema).default([]),
  ranking: RankingConfigSchema,
  slots: SlotLimitsSchema,
  transition: TransitionSchema,
  audio: AudioConfigSchema,
  render: RenderConfigSchema
})
export type Template = z.infer<typeof TemplateSchema>

/** CONTENT — variable */
export const MediaRefSchema = z.object({
  path: z.string(),
  kind: z.enum(['video', 'image']),
  assetKey: z.string()
})
export type MediaRef = z.infer<typeof MediaRefSchema>

export const SlotSchema = z.object({
  id: z.string(),
  media: MediaRefSchema.nullable().default(null),
  trimStart: z.number().default(0),
  duration: z.number().nullable().default(null),
  title: z.string().default(''),
  subtitle: z.string().default(''),
  rankLabel: z.string().nullable().default(null),
  fit: z.enum(['fill', 'fit']).nullable().default(null),
  crop: z.object({ x: z.number(), y: z.number() }).default({ x: 0.5, y: 0.5 }),
  audio: z
    .object({ muted: z.boolean().nullable(), volume: z.number().nullable() })
    .default({ muted: null, volume: null }),
  transitionIn: z.enum(['inherit', 'cut', 'fade']).default('inherit')
})
export type Slot = z.infer<typeof SlotSchema>

export const OverridesSchema = z.object({
  ranking: z
    .object({
      direction: z.enum(['countdown', 'ascending']).optional(),
      startNumber: z.number().int().nullable().optional(),
      format: z.string().optional(),
      numerals: z.enum(['latin', 'arabic-indic']).optional()
    })
    .default({}),
  transition: z
    .object({
      type: z.enum(['cut', 'fade']).optional(),
      duration: z.number().optional()
    })
    .default({}),
  music: z
    .object({
      mode: z.enum(['template', 'none', 'custom']),
      file: z.string().optional(),
      volume: z.number().optional(),
      loop: z.boolean().optional()
    })
    .default({ mode: 'template' }),
  originalAudio: z
    .object({ keep: z.boolean().optional(), volume: z.number().optional() })
    .default({})
})
export type Overrides = z.infer<typeof OverridesSchema>

export const VideoInstanceSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  source: z.object({
    templateId: z.string(),
    templateName: z.string(),
    templateUpdatedAt: z.string()
  }),
  design: TemplateSchema,
  mainTitle: z.string().default(''),
  overrides: OverridesSchema,
  slots: z.array(SlotSchema),
  export: z.object({ fileName: z.string().nullable().default(null) })
})
export type VideoInstance = z.infer<typeof VideoInstanceSchema>

export const MediaAssetSchema = z.object({
  key: z.string(),
  sourcePath: z.string(),
  size: z.number(),
  mtimeMs: z.number(),
  kind: z.enum(['video', 'image']),
  durationSec: z.number(),
  width: z.number(),
  height: z.number(),
  fps: z.number().nullable(),
  isVfr: z.boolean(),
  hasAudio: z.boolean(),
  videoCodec: z.string().nullable(),
  audioCodec: z.string().nullable(),
  pixelFormat: z.string().nullable(),
  isHdr: z.boolean(),
  thumbPath: z.string().nullable(),
  thumbStatus: z.enum(['pending', 'ready', 'failed']),
  proxyPath: z.string().nullable(),
  proxyStatus: z.enum(['pending', 'ready', 'failed']),
  status: z.enum(['ok', 'missing', 'unreadable', 'unsupported', 'too_short']),
  warnings: z.array(z.string())
})
export type MediaAsset = z.infer<typeof MediaAssetSchema>

export const AppSettingsSchema = z.object({
  outputDir: z.string(),
  ffmpegPathOverride: z.string().nullable().default(null),
  lastOpened: z
    .object({ kind: z.enum(['template', 'video']), id: z.string() })
    .nullable()
    .default(null),
  cleanExit: z.boolean().default(true),
  startersSeeded: z.boolean().default(false)
})
export type AppSettings = z.infer<typeof AppSettingsSchema>

/** IPC envelope (§9) */
export type AppError = { code: string; message: string; detail?: string }
export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError }

export type Severity = 'error' | 'warning'
export interface Issue {
  severity: Severity
  code: string
  path: string
  message: string
  /** index into instance.slots when the issue points at a slot */
  slotIndex?: number
}
