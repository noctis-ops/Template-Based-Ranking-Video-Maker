import fs from 'node:fs'
import path from 'node:path'
import type { Issue, Template } from '@shared/schema'
import { TemplateSchema } from '@shared/schema'
import { createDefaultTemplate } from '@shared/defaults'
import { validateTemplate } from '@shared/validate'
import { copyDir, listDirs, rmSafe, statSafe, tryReadJson, writeJsonAtomic } from './fsx'
import type { Logger } from './logger'
import type { OpenedTemplate, TemplateSummary } from '@shared/ipc'
import { BUNDLED_FACES, SELECTABLE_FAMILIES } from '@shared/fonts'

export interface TemplateStoreDeps {
  templatesDir: string
  starterDir: string
  fontsDir: string
  logger: Logger
  /** `app://template/<id>/...` URL builder */
  assetUrl: (id: string, rel: string, updatedAt?: string) => string
}

export class TemplateStore {
  constructor(private readonly deps: TemplateStoreDeps) {}

  availableFonts(): string[] {
    const imported = new Set<string>()
    for (const id of listDirs(this.deps.templatesDir)) {
      const dir = path.join(this.deps.templatesDir, id, 'assets', 'fonts')
      try {
        for (const f of fs.readdirSync(dir)) if (/\.(ttf|otf|woff2?)$/i.test(f)) imported.add(path.basename(f, path.extname(f)))
      } catch {
        /* no imported fonts */
      }
    }
    return [...SELECTABLE_FAMILIES, ...imported]
  }

  private dir(id: string): string {
    return path.join(this.deps.templatesDir, id)
  }

  private file(id: string): string {
    return path.join(this.dir(id), 'template.json')
  }

  private assetChecker(id: string): (rel: string) => boolean {
    return (rel) => fs.existsSync(path.join(this.dir(id), rel))
  }

  list(): TemplateSummary[] {
    const summaries: TemplateSummary[] = []
    const templatesDir = this.deps.templatesDir
    let entries: fs.Dirent[] = []
    try {
      entries = fs.readdirSync(templatesDir, { withFileTypes: true })
    } catch {
      return summaries
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const id = entry.name
      const read = tryReadJson<unknown>(this.file(id))
      if (!read.ok) {
        summaries.push({
          id,
          name: id,
          updatedAt: '',
          createdAt: '',
          thumbUrl: null,
          invalid: true,
          issues: [
            {
              severity: 'error',
              code: 'T_FORMAT',
              path: '',
              message: 'Template file is unreadable. Restore the backup or open the folder.'
            }
          ],
          hasDraft: false
        })
        continue
      }
      const issues = validateTemplate(read.data, { fonts: this.availableFonts() })
      const parsed = TemplateSchema.safeParse(read.data)
      summaries.push({
        id,
        name: parsed.success ? parsed.data.name : id,
        updatedAt: parsed.success ? parsed.data.updatedAt : '',
        createdAt: parsed.success ? parsed.data.createdAt : '',
        thumbUrl: fs.existsSync(path.join(this.dir(id), 'thumb.png'))
          ? this.deps.assetUrl(id, 'thumb.png', parsed.success ? parsed.data.updatedAt : undefined)
          : null,
        invalid: issues.some((i) => i.severity === 'error'),
        issues,
        hasDraft: fs.existsSync(path.join(this.dir(id), 'template.draft.json'))
      })
    }
    return summaries.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
  }

  create(input: { name: string; width: number; height: number }): OpenedTemplate {
    const id = `tpl_${crypto.randomUUID()}`
    const template = createDefaultTemplate({ id, name: input.name, width: input.width, height: input.height })
    fs.mkdirSync(path.join(this.dir(id), 'assets'), { recursive: true })
    writeJsonAtomic(this.file(id), template, { backup: false })
    this.deps.logger.info('template', `created ${id}`)
    return { template, issues: [], draft: null, thumbUrl: null }
  }

  open(id: string): OpenedTemplate {
    const main = tryReadJson<unknown>(this.file(id))
    let template: Template | null = null
    let issues: Issue[] = []
    if (main.ok) {
      const parsed = TemplateSchema.safeParse(main.data)
      issues = validateTemplate(main.data, {
        fonts: this.availableFonts(),
        assetExists: this.assetChecker(id)
      })
      if (parsed.success) template = parsed.data
    }
    const draftRead = tryReadJson<unknown>(path.join(this.dir(id), 'template.draft.json'))
    let draft: Template | null = null
    if (draftRead.ok) {
      const parsed = TemplateSchema.safeParse(draftRead.data)
      if (parsed.success) draft = parsed.data
      else {
        // §22.1 — a corrupted draft is ignored and deleted, the template is untouched
        rmSafe(path.join(this.dir(id), 'template.draft.json'))
        this.deps.logger.warn('template', `discarded corrupted draft for ${id}`)
      }
    }
    if (!template) {
      // automatic recovery from `.bak`
      const backup = tryReadJson<unknown>(`${this.file(id)}.bak`)
      if (backup.ok) {
        const parsed = TemplateSchema.safeParse(backup.data)
        if (parsed.success) {
          template = parsed.data
          issues = validateTemplate(backup.data, {
            fonts: this.availableFonts(),
            assetExists: this.assetChecker(id)
          })
          writeJsonAtomic(this.file(id), template)
          this.deps.logger.warn('template', `restored ${id} from backup`)
          return {
            template,
            issues: [
              {
                severity: 'warning',
                code: 'T_RESTORED',
                path: '',
                message: 'Restored previous save; last changes may be lost.'
              },
              ...issues
            ],
            draft,
            thumbUrl: this.thumbUrl(id, template.updatedAt)
          }
        }
      }
      throw Object.assign(new Error('Template could not be read.'), { code: 'E_TEMPLATE_CORRUPT' })
    }
    return { template, issues, draft, thumbUrl: this.thumbUrl(id, template.updatedAt) }
  }

  save(template: Template): { template: Template; issues: Issue[] } {
    const issues = validateTemplate(template, {
      fonts: this.availableFonts(),
      assetExists: this.assetChecker(template.id)
    })
    if (issues.some((i) => i.severity === 'error')) {
      return { template, issues }
    }
    const next: Template = { ...template, updatedAt: new Date().toISOString() }
    fs.mkdirSync(path.join(this.dir(template.id), 'assets'), { recursive: true })
    writeJsonAtomic(this.file(template.id), next)
    rmSafe(path.join(this.dir(template.id), 'template.draft.json'))
    this.pruneAssets(next)
    return { template: next, issues }
  }

  /**
   * §10.1 — assets that are no longer referenced by a saved template are deleted.
   * The template thumbnail is explicitly preserved (it is regenerated by the caller).
   */
  private pruneAssets(template: Template): void {
    const dir = path.join(this.dir(template.id), 'assets')
    if (!fs.existsSync(dir)) return
    const referenced = new Set<string>()
    if (template.background.image) referenced.add(norm(template.background.image))
    if (template.audio.music.file) referenced.add(norm(template.audio.music.file))
    for (const d of template.decorations) referenced.add(norm(d.file))
    const walk = (sub: string): void => {
      for (const entry of fs.readdirSync(path.join(dir, sub), { withFileTypes: true })) {
        const rel = path.join(sub, entry.name).replace(/\\/g, '/')
        if (entry.isDirectory()) walk(rel)
        else if (!referenced.has(`assets/${rel}`)) {
          rmSafe(path.join(dir, rel))
          this.deps.logger.info('template', `pruned unused asset ${template.id}/${rel}`)
        }
      }
    }
    walk('')
  }

  saveDraft(template: Template): void {
    writeJsonAtomic(path.join(this.dir(template.id), 'template.draft.json'), template, { backup: false })
  }

  discardDraft(id: string): void {
    rmSafe(path.join(this.dir(id), 'template.draft.json'))
  }

  duplicate(id: string): TemplateSummary {
    const source = this.open(id)
    const newId = `tpl_${crypto.randomUUID()}`
    const now = new Date().toISOString()
    const copy: Template = {
      ...source.template,
      id: newId,
      name: `${source.template.name} (copy)`,
      createdAt: now,
      updatedAt: now
    }
    fs.mkdirSync(this.dir(newId), { recursive: true })
    copyDir(path.join(this.dir(id), 'assets'), path.join(this.dir(newId), 'assets'))
    writeJsonAtomic(this.file(newId), copy, { backup: false })
    const thumb = path.join(this.dir(id), 'thumb.png')
    if (fs.existsSync(thumb)) fs.copyFileSync(thumb, path.join(this.dir(newId), 'thumb.png'))
    const summary = this.list().find((t) => t.id === newId)
    if (!summary) throw new Error('duplicate failed')
    return summary
  }

  rename(id: string, name: string): void {
    const opened = this.open(id)
    const next = { ...opened.template, name, updatedAt: new Date().toISOString() }
    writeJsonAtomic(this.file(id), next)
  }

  remove(id: string, trash: (p: string) => Promise<boolean>): Promise<boolean> {
    return trash(this.dir(id))
  }

  restoreBackup(id: string): OpenedTemplate {
    const backup = tryReadJson<unknown>(`${this.file(id)}.bak`)
    if (!backup.ok) throw Object.assign(new Error('No backup available.'), { code: 'E_NO_BACKUP' })
    const parsed = TemplateSchema.safeParse(backup.data)
    if (!parsed.success) throw Object.assign(new Error('The backup is also invalid.'), { code: 'E_BACKUP_INVALID' })
    writeJsonAtomic(this.file(id), parsed.data)
    return this.open(id)
  }

  /** Copies a user-picked file into `<template>/assets/<kind>/` and returns its relative path. */
  importAsset(id: string, sourcePath: string, kind: 'background' | 'decoration' | 'music' | 'font'): { relativePath: string } {
    const dirName = kind === 'music' ? 'music' : kind === 'font' ? 'fonts' : 'images'
    const targetDir = path.join(this.dir(id), 'assets', dirName)
    fs.mkdirSync(targetDir, { recursive: true })
    const safeName = path.basename(sourcePath).replace(/[<>:"/\\|?*]/g, '_')
    let target = path.join(targetDir, safeName)
    let i = 2
    while (fs.existsSync(target)) {
      const ext = path.extname(safeName)
      target = path.join(targetDir, `${path.basename(safeName, ext)} (${i})${ext}`)
      i++
    }
    fs.copyFileSync(sourcePath, target)
    return { relativePath: `assets/${dirName}/${path.basename(target)}`.replace(/\\/g, '/') }
  }

  thumbUrl(id: string, updatedAt?: string): string | null {
    if (!fs.existsSync(path.join(this.dir(id), 'thumb.png'))) return null
    return this.deps.assetUrl(id, 'thumb.png', updatedAt)
  }

  /** §18.1 / §24.6 — seed the starter template once, on an empty library. */
  seedStarter(): boolean {
    if (listDirs(this.deps.templatesDir).length > 0) return false
    const starter = path.join(this.deps.starterDir, 'top10-neon')
    if (!fs.existsSync(starter)) {
      this.deps.logger.warn('template', 'starter template missing — skipped')
      return false
    }
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(starter, 'template.json'), 'utf8')) as Template
      const id = `tpl_${crypto.randomUUID()}`
      const now = new Date().toISOString()
      const copy: Template = { ...raw, id, createdAt: now, updatedAt: now }
      fs.mkdirSync(this.dir(id), { recursive: true })
      copyDir(path.join(starter, 'assets'), path.join(this.dir(id), 'assets'))
      writeJsonAtomic(this.file(id), copy, { backup: false })
      const thumb = path.join(starter, 'thumb.png')
      if (fs.existsSync(thumb)) fs.copyFileSync(thumb, path.join(this.dir(id), 'thumb.png'))
      this.deps.logger.info('template', `seeded starter template ${id}`)
      return true
    } catch (err) {
      this.deps.logger.warn('template', 'starter template could not be seeded', String(err))
      return false
    }
  }

  /** Used by VideoStore.createFromTemplate — deep copy of design + assets. */
  readForSnapshot(id: string): { template: Template; issues: Issue[]; dir: string } {
    const opened = this.open(id)
    return { template: opened.template, issues: opened.issues, dir: this.dir(id) }
  }

  assetsDir(id: string): string {
    return path.join(this.dir(id), 'assets')
  }

  exists(id: string): boolean {
    return Boolean(statSafe(this.file(id)))
  }

  fontFaceFiles(): { family: string; weight: number; file: string }[] {
    return BUNDLED_FACES.map((f) => ({ family: f.family, weight: f.weight, file: path.join(this.deps.fontsDir, f.file) }))
  }
}

function norm(p: string): string {
  return p.replace(/\\/g, '/')
}
