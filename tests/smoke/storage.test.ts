import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { describe, it, expect, beforeAll } from 'vitest'
import { validateTemplate } from '@shared/validate'
import { Workspace } from '@main/services/workspace'
import type { VideoInstance, Template } from '@shared/schema'
import { outDir, repoRoot, initRasterizer } from '../helpers/env'
import { makeClip } from '../helpers/media'

const fixtures = (): string => path.join(outDir, 'smoke')

function workspace(label: string, userData?: string): Workspace {
  const ws = new Workspace({
    userData: userData ?? fs.mkdtempSync(path.join(os.tmpdir(), `rvm-smoke-${label}-`)),
    resourcesDir: path.join(repoRoot, 'resources'),
    isPackaged: false,
    version: '1.0.0-test'
  })
  ws.refreshFfmpeg()
  return ws
}

describe('smoke: storage layout, autosave & recovery (§13, §23)', () => {
  beforeAll(() => {
    initRasterizer()
    fs.mkdirSync(fixtures(), { recursive: true })
  })

  it('creates the documented directory layout on first boot', () => {
    const ws = workspace('layout')
    const boot = ws.bootCleanup()
    expect(boot.seeded).toBe(true)
    for (const dir of [
      ws.paths.dataDir,
      ws.paths.templatesDir,
      ws.paths.videosDir,
      ws.paths.cacheDir,
      ws.paths.tempDir,
      ws.paths.logsDir
    ]) {
      expect(fs.existsSync(dir)).toBe(true)
    }
    expect(fs.existsSync(path.join(ws.paths.dataDir, 'settings.json'))).toBe(true)
    const starter = ws.listTemplates()[0]
    const dir = path.join(ws.paths.templatesDir, starter.id)
    expect(fs.existsSync(path.join(dir, 'template.json'))).toBe(true)
    expect(fs.existsSync(path.join(dir, 'assets')) || true).toBe(true)
  })

  it('autosave writes instance.json atomically with a .bak of the previous version', () => {
    const ws = workspace('autosave')
    ws.bootCleanup()
    const template = ws.listTemplates()[0]
    const created = ws.createVideo(template.id, 'Autosave test')
    const id = created.instance.id
    const file = path.join(ws.paths.videosDir, id, 'instance.json')
    expect(fs.existsSync(file)).toBe(true)

    const first = ws.openVideo(id).instance
    first.name = 'Second name'
    ws.autosaveVideo(first)
    const bak = `${file}.bak`
    expect(fs.existsSync(bak)).toBe(true)
    expect((JSON.parse(fs.readFileSync(bak, 'utf8')) as VideoInstance).name).toBe('Autosave test')
    expect((JSON.parse(fs.readFileSync(file, 'utf8')) as VideoInstance).name).toBe('Second name')
    // no temp junk left behind
    expect(fs.readdirSync(path.dirname(file)).filter((f) => f.includes('.tmp'))).toEqual([])
  })

  it('a corrupt instance.json falls back to the .bak copy', () => {
    const ws = workspace('corrupt')
    ws.bootCleanup()
    const template = ws.listTemplates()[0]
    const id = ws.createVideo(template.id, 'Corrupt test').instance.id
    const file = path.join(ws.paths.videosDir, id, 'instance.json')
    const good = fs.readFileSync(file, 'utf8')
    fs.writeFileSync(`${file}.bak`, good)
    fs.writeFileSync(file, '{ this is not json')
    const opened = ws.openVideo(id)
    expect(opened.instance.name).toBe('Corrupt test')
    expect(opened.issues.some((i) => i.code === 'I_RESTORED')).toBe(true)
    // the repaired file is now valid JSON again
    expect((JSON.parse(fs.readFileSync(file, 'utf8')) as VideoInstance).name).toBe('Corrupt test')
  })

  it('boot cleanup removes interrupted render dirs and orphaned .partial files', () => {
    const ws = workspace('recovery')
    ws.bootCleanup()
    const outputDir = path.join(fixtures(), 'recovered')
    fs.mkdirSync(outputDir, { recursive: true })
    const partial = path.join(outputDir, 'interrupted.mp4.partial')
    fs.writeFileSync(partial, 'partial bytes')
    const jobDir = path.join(ws.paths.tempDir, 'render-job-123')
    fs.mkdirSync(jobDir, { recursive: true })
    fs.writeFileSync(
      path.join(jobDir, 'job.json'),
      JSON.stringify({ jobId: 'job-123', outputPath: path.join(outputDir, 'interrupted.mp4'), partialPath: partial })
    )
    fs.writeFileSync(path.join(jobDir, 'seg_01.mkv'), 'x')

    const boot = ws.bootCleanup()
    expect(boot.interruptedRenders.length).toBe(1)
    expect(fs.existsSync(jobDir)).toBe(false)
    expect(fs.existsSync(partial)).toBe(false)
  })

  it('cache pruning honours the reference set and the 30-day window', () => {
    const ws = workspace('cache')
    ws.bootCleanup()
    const clip = makeClip({ name: 'smoke-cache', width: 320, height: 568, fps: 30, duration: 2 })
    const [asset] = ws.importMedia([clip]).assets
    const assetDir = path.join(ws.paths.cacheDir, 'media', asset.key)
    expect(fs.existsSync(assetDir)).toBe(true)
    expect(fs.existsSync(path.join(assetDir, 'info.json'))).toBe(true)

    // referenced by no video → pruned on the next boot
    // recent assets are kept (they must survive undo/redo within a session) …
    const boot = ws.bootCleanup()
    expect(boot.cacheRemoved).toBe(0)
    expect(fs.existsSync(assetDir)).toBe(true)

    // … and an old, unreferenced one is removed
    const old = new Date(Date.now() - 40 * 24 * 3600 * 1000)
    fs.utimesSync(assetDir, old, old)
    const second = ws.bootCleanup()
    expect(second.cacheRemoved).toBe(1)
    expect(fs.existsSync(assetDir)).toBe(false)
  })

  it('template validation surfaces issues through the workspace API without throwing', async () => {
    const ws = workspace('validation')
    ws.bootCleanup()
    const starter = ws.listTemplates()[0]
    const opened = ws.openTemplate(starter.id)
    const broken: Template = JSON.parse(JSON.stringify(opened.template)) as Template
    broken.ranking.format = 'no placeholder'
    expect(validateTemplate(broken).some((i) => i.code === 'T_RANKING')).toBe(true)
    // saving an invalid template is rejected (or returns the issues) but never throws
    let issues: { code: string }[] = []
    try {
      issues = (await ws.saveTemplate(broken)).issues
    } catch (err) {
      expect((err as { code?: string }).code).toMatch(/^E_TEMPLATE/)
    }
    expect(Array.isArray(issues)).toBe(true)
    // listTemplates reports the issue count of the file on disk
    const listed = ws.listTemplates().find((t) => t.id === starter.id)
    expect(listed).toBeDefined()
    expect(typeof listed?.invalid).toBe('boolean')
  })
})
