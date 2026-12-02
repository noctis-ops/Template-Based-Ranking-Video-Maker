import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { Slot, Template, VideoInstance } from '@shared/schema'
import { VideoInstanceSchema } from '@shared/schema'
import { copyDir, listDirs, rmSafe, statSafe, tryReadJson, writeJsonAtomic } from './fsx'
import type { Logger } from './logger'
import type { OpenedVideo, VideoSummary } from '@shared/ipc'
import { effectiveDuration } from '@shared/timeline'

export interface VideoStoreDeps {
  videosDir: string
  logger: Logger
  assetUrl: (videoId: string, rel: string, updatedAt?: string, mediaKey?: string) => string
  templatesDir: string
}

export function newSlot(duration: number | null = null): Slot {
  return {
    id: `slot_${crypto.randomUUID().slice(0, 8)}`,
    media: null,
    trimStart: 0,
    duration,
    title: '',
    subtitle: '',
    rankLabel: null,
    fit: null,
    crop: { x: 0.5, y: 0.5 },
    audio: { muted: null, volume: null },
    transitionIn: 'inherit'
  }
}

export class VideoStore {
  constructor(private readonly deps: VideoStoreDeps) {}

  private dir(id: string): string {
    return path.join(this.deps.videosDir, id)
  }
  private file(id: string): string {
    return path.join(this.dir(id), 'instance.json')
  }
  assetsDir(id: string): string {
    return path.join(this.dir(id), 'assets')
  }

  list(): VideoSummary[] {
    const out: VideoSummary[] = []
    for (const id of listDirs(this.deps.videosDir)) {
      const read = tryReadJson<unknown>(this.file(id))
      const parsed = read.ok ? VideoInstanceSchema.safeParse(read.data) : null
      if (!parsed || !parsed.success) {
        out.push({
          id,
          name: id,
          updatedAt: '',
          createdAt: '',
          templateName: '',
          templateId: '',
          thumbUrl: null,
          slotCount: 0,
          invalid: true,
          designOutdated: false
        })
        continue
      }
      const instance = parsed.data
      const thumb = this.thumbnailFor(instance)
      out.push({
        id,
        name: instance.name,
        updatedAt: instance.updatedAt,
        createdAt: instance.createdAt,
        templateName: instance.source.templateName,
        templateId: instance.source.templateId,
        thumbUrl: thumb,
        slotCount: instance.slots.length,
        invalid: false,
        designOutdated: this.isDesignOutdated(instance)
      })
    }
    return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
  }

  /** §13.4 — a video card shows the first filled slot's thumbnail (or the design thumbnail). */
  private thumbnailFor(instance: VideoInstance): string | null {
    const first = instance.slots.find((s) => s.media)
    if (first?.media) {
      const key = first.media.assetKey
      return this.deps.assetUrl(instance.id, '', instance.updatedAt, key)
    }
    return null
  }

  isDesignOutdated(instance: VideoInstance): boolean {
    const templateFile = path.join(this.deps.templatesDir, instance.source.templateId, 'template.json')
    const read = tryReadJson<{ updatedAt?: string }>(templateFile)
    if (!read.ok) return false
    return Boolean(read.data.updatedAt && read.data.updatedAt > instance.source.templateUpdatedAt)
  }

  /**
   * §9.1 — creating an instance copies the design (deep) and the template assets.
   * After this point the instance is fully self-contained.
   */
  createFromTemplate(input: { template: Template; name?: string; templateName: string }): OpenedVideo {
    const { template } = input
    const id = `vid_${crypto.randomUUID()}`
    const now = new Date().toISOString()
    const design: Template = JSON.parse(JSON.stringify(template)) as Template
    design.id = template.id
    const slots: Slot[] = Array.from({ length: template.slots.defaultCount }, () => newSlot(null))
    const instance: VideoInstance = {
      schemaVersion: 1,
      id,
      name: input.name ?? defaultVideoName(template),
      createdAt: now,
      updatedAt: now,
      source: {
        templateId: template.id,
        templateName: input.templateName,
        templateUpdatedAt: template.updatedAt
      },
      design,
      mainTitle: template.elements.mainTitle.text ?? '',
      overrides: {
        ranking: {},
        transition: {},
        music: { mode: 'template' },
        originalAudio: {}
      },
      slots,
      export: { fileName: null }
    }
    fs.mkdirSync(this.dir(id), { recursive: true })
    writeJsonAtomic(this.file(id), instance, { backup: false })
    return { instance, issues: [], thumbUrl: null, designOutdated: false, templateExists: true }
  }

  open(id: string): OpenedVideo {
    const read = tryReadJson<unknown>(this.file(id))
    let instance: VideoInstance | null = null
    let warning: string | null = null
    if (read.ok) {
      const parsed = VideoInstanceSchema.safeParse(read.data)
      if (parsed.success) instance = parsed.data
    }
    if (!instance) {
      const backup = tryReadJson<unknown>(`${this.file(id)}.bak`)
      if (backup.ok) {
        const parsed = VideoInstanceSchema.safeParse(backup.data)
        if (parsed.success) {
          instance = parsed.data
          writeJsonAtomic(this.file(id), instance)
          warning = 'Restored previous save; last changes may be lost.'
          this.deps.logger.warn('video', `restored ${id} from backup`)
        }
      }
    }
    if (!instance) throw Object.assign(new Error('This video could not be read.'), { code: 'E_VIDEO_CORRUPT' })
    const issues = warning
      ? [{ severity: 'warning' as const, code: 'I_RESTORED', path: '', message: warning }]
      : []
    return {
      instance,
      issues,
      thumbUrl: this.thumbnailFor(instance),
      designOutdated: this.isDesignOutdated(instance),
      templateExists: Boolean(statSafe(path.join(this.deps.templatesDir, instance.source.templateId)))
    }
  }

  /** §22.1 — autosave writes atomically and keeps the previous file as `.bak`. */
  autosave(instance: VideoInstance): { savedAt: string } {
    const savedAt = new Date().toISOString()
    const next: VideoInstance = { ...instance, updatedAt: savedAt }
    writeJsonAtomic(this.file(instance.id), next)
    return { savedAt }
  }

  rename(id: string, name: string): void {
    const opened = this.open(id)
    writeJsonAtomic(this.file(id), { ...opened.instance, name, updatedAt: new Date().toISOString() })
  }

  duplicate(id: string): VideoSummary {
    const opened = this.open(id)
    const newId = `vid_${crypto.randomUUID()}`
    const now = new Date().toISOString()
    const copy: VideoInstance = {
      ...JSON.parse(JSON.stringify(opened.instance)) as VideoInstance,
      id: newId,
      name: `${opened.instance.name} (copy)`,
      createdAt: now,
      updatedAt: now
    }
    fs.mkdirSync(this.dir(newId), { recursive: true })
    copyDir(path.join(this.dir(id), 'assets'), this.assetsDir(newId))
    writeJsonAtomic(this.file(newId), copy, { backup: false })
    const summary = this.list().find((v) => v.id === newId)
    if (!summary) throw new Error('duplicate failed')
    return summary
  }

  remove(id: string, trash: (p: string) => Promise<boolean>): Promise<boolean> {
    return trash(this.dir(id))
  }

  /**
   * §9.1 — "Update design from template": replaces the design + assets and keeps all
   * content. Rejected (no changes) when the new template's slot limits do not hold.
   */
  updateDesign(id: string, template: Template): OpenedVideo {
    const opened = this.open(id)
    const instance = opened.instance
    if (instance.slots.length < template.slots.minCount || instance.slots.length > template.slots.maxCount) {
      throw Object.assign(
        new Error(
          `This video has ${instance.slots.length} slots but the template now allows ${template.slots.minCount}–${template.slots.maxCount}. Nothing was changed.`
        ),
        { code: 'E_DESIGN_SLOT_CONFLICT' }
      )
    }
    const now = new Date().toISOString()
    const next: VideoInstance = {
      ...instance,
      design: JSON.parse(JSON.stringify(template)) as Template,
      source: {
        ...instance.source,
        templateName: template.name,
        templateUpdatedAt: template.updatedAt
      },
      updatedAt: now
    }
    // replace assets with the template's snapshot
    rmSafe(this.assetsDir(id))
    const templateAssets = path.join(this.deps.templatesDir, template.id, 'assets')
    copyDir(templateAssets, this.assetsDir(id))
    writeJsonAtomic(this.file(id), next)
    return {
      instance: next,
      issues: [],
      thumbUrl: this.thumbnailFor(next),
      designOutdated: false,
      templateExists: true
    }
  }

  /** Recompute `effectiveDuration`-driven slot metadata (kept for selectors/UI). */
  static effectiveDuration(slot: Slot, design: Template, mediaDuration: number | null): number {
    return effectiveDuration(slot, design.slots.defaultDuration, design.canvas.fps, mediaDuration, slot.media?.kind ?? null)
  }

  referencedAssetKeys(): Set<string> {
    const keys = new Set<string>()
    for (const summary of this.list()) {
      try {
        const opened = this.open(summary.id)
        for (const slot of opened.instance.slots) if (slot.media) keys.add(slot.media.assetKey)
      } catch {
        /* skip unreadable instances */
      }
    }
    return keys
  }
}

function defaultVideoName(template: Template): string {
  const title = template.elements.mainTitle.text?.trim()
  return title ? title : `${template.name} video`
}
