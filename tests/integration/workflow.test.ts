import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { describe, it, expect, beforeAll } from 'vitest'
import { Workspace } from '@main/services/workspace'
import type { VideoInstance } from '@shared/schema'
import { outDir, fixturesDir, repoRoot, initRasterizer, defaultOverlayRenderer } from '../helpers/env'
import { makeClip, makeMusic, makePng } from '../helpers/media'

const run = (): string => path.join(outDir, 'workflow')

function newWorkspace(label: string): Workspace {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), `rvm-${label}-`))
  const ws = new Workspace({
    userData,
    resourcesDir: path.join(repoRoot, 'resources'),
    isPackaged: false,
    version: '1.0.0-test'
  })
  ws.refreshFfmpeg()
  ws.setOverlayCapture(defaultOverlayRenderer)
  return ws
}

function probe(file: string): {
  streams: { codec_type: string; codec_name: string; width?: number; height?: number; r_frame_rate?: string; pix_fmt?: string }[]
  format: { duration: string; format_name: string }
} {
  const ffprobe = path.join(repoRoot, 'resources', 'bin', process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe')
  const res = spawnSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], {
    encoding: 'utf8'
  })
  if (res.status !== 0) throw new Error(res.stderr)
  return JSON.parse(res.stdout)
}

function faststart(file: string): boolean {
  const data = fs.readFileSync(file)
  const moov = data.indexOf(Buffer.from('moov'))
  const mdat = data.indexOf(Buffer.from('mdat'))
  return moov >= 0 && mdat >= 0 && moov < mdat
}

function meanVolume(file: string): number {
  const ffmpeg = path.join(repoRoot, 'resources', 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
  const res = spawnSync(ffmpeg, ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], {
    encoding: 'utf8'
  })
  const m = /mean_volume: (-?[\d.]+) dB/.exec(res.stderr)
  return m ? Number(m[1]) : -999
}

describe('end-to-end workflow (Workspace)', () => {
  beforeAll(() => {
    initRasterizer()
    fs.mkdirSync(run(), { recursive: true })
  })

  it('Template → Video → Media → Edit → Autosave → Render', async () => {
    const ws = newWorkspace('flow')

    /* 1. boot: starter template is seeded */
    const boot = ws.bootCleanup()
    expect(boot.seeded).toBe(true)
    const templates = ws.listTemplates()
    expect(templates.length).toBe(1)
    const starter = templates[0]
    expect(starter.invalid).toBe(false)

    /* 2. open + save writes template.json and a thumbnail */
    const opened = ws.openTemplate(starter.id)
    expect(opened.template.canvas).toMatchObject({ width: 1080, height: 1920, fps: 30 })
    const saved = await ws.saveTemplate({ ...opened.template, name: 'Top 10 — Arabic test' })
    expect(saved.issues.filter((i) => i.severity === 'error')).toEqual([])
    const thumbFile = path.join(ws.paths.templatesDir, starter.id, 'thumb.png')
    expect(fs.existsSync(thumbFile)).toBe(true)
    expect(fs.statSync(thumbFile).size).toBeGreaterThan(1000)

    /* 3. create a video instance from the template (design snapshot) */
    const video = ws.createVideo(starter.id, 'أفضل 10 ألعاب')
    expect(video.instance.slots).toHaveLength(10)
    expect(video.instance.mainTitle).toBe(opened.template.elements.mainTitle.text)
    expect(video.instance.design.id).toBe(starter.id)
    expect(video.instance.source.templateId).toBe(starter.id)
    const instanceId = video.instance.id

    /* 4. media: import real files of different shapes */
    const landscape = makeClip({ name: 'wf-landscape', width: 1280, height: 720, fps: 25, duration: 6 })
    const portrait = makeClip({ name: 'wf-portrait', width: 720, height: 1280, fps: 30, duration: 3, audio: 'none' })
    const square = makeClip({ name: 'wf-square', width: 640, height: 640, fps: 24, duration: 8, audio: 'mono44' })
    const imagePng = makePng('wf-image', 800, 1200)
    const music = makeMusic('wf-music', 5)
    const badFile = path.join(fixturesDir, 'wf-corrupt.mp4')
    fs.writeFileSync(badFile, 'this is definitely not a video')

    const imported = ws.importMedia([landscape, portrait, square, imagePng])
    expect(imported.rejected).toEqual([])
    expect(imported.assets).toHaveLength(4)
    for (const asset of imported.assets) {
      expect(asset.status).toBe('ok')
      expect(asset.width).toBeGreaterThan(0)
      expect(asset.thumbStatus).toBe('ready')
      expect(fs.existsSync(asset.thumbPath ?? '')).toBe(true)
    }
    expect(imported.assets.find((a) => a.kind === 'image')?.durationSec).toBe(0)

    /* 5. a corrupt file is rejected with a clear error and changes nothing */
    const rejected = ws.importMedia([badFile])
    expect(rejected.assets).toHaveLength(0)
    expect(rejected.rejected[0].code).toBe('E_MEDIA_UNREADABLE')

    /* 6. assign media to slots, edit Arabic content */
    const current = ws.openVideo(instanceId).instance
    const withMedia: VideoInstance = JSON.parse(JSON.stringify(current))
    const assets = imported.assets
    withMedia.slots = withMedia.slots.slice(0, 4).map((slot, i) => ({
      ...slot,
      media: { path: assets[i].sourcePath, kind: assets[i].kind, assetKey: assets[i].key },
      title: ['Elden Ring 🎮', 'المركز الأول', 'Top 10 سيارات 🚗', 'أفضل 10 Games'][i],
      subtitle: ['أفضل عالم مفتوح', '', 'الْمَرْكَزُ الْأَوَّلُ', '١٠ أفضل'][i],
      duration: i === 0 ? null : 2
    }))
    withMedia.mainTitle = 'أفضل 10 ألعاب'
    withMedia.overrides.music = { mode: 'custom', file: music, volume: 0.3, loop: true }
    ws.autosaveVideo(withMedia)

    /* 7. autosave survives a "restart" (new Workspace on the same userData) */
    const reopened = new Workspace({
      userData: path.dirname(ws.paths.dataDir),
      resourcesDir: path.join(repoRoot, 'resources'),
      isPackaged: false,
      version: '1.0.0-test'
    })
    reopened.refreshFfmpeg()
    const afterRestart = reopened.openVideo(instanceId)
    expect(afterRestart.instance.slots).toHaveLength(4)
    expect(afterRestart.instance.mainTitle).toBe('أفضل 10 ألعاب')
    expect(afterRestart.instance.slots[1].title).toBe('المركز الأول')

    /* 8. validation: the empty slots before trimming were errors, now clean */
    const issues = reopened.validateInstance(afterRestart.instance)
    expect(issues.filter((i) => i.severity === 'error')).toEqual([])

    /* 9. render a real MP4 */
    const progress: number[] = []
    const result = await new Promise<{ outputPath: string; durationSec: number }>((resolve, reject) => {
      void reopened
        .startRender(
          {
            instance: afterRestart.instance,
            outputDir: run(),
            fileName: 'workflow-arabic'
          },
          {
            onProgress: (p) => progress.push(p.percent),
            onDone: (d) => resolve({ outputPath: d.outputPath, durationSec: d.durationSec }),
            onError: (e) => reject(new Error(`${e.code}: ${e.message}`))
          }
        )
        .catch(reject)
    })

    expect(fs.existsSync(result.outputPath)).toBe(true)
    expect(fs.existsSync(`${result.outputPath}.partial`)).toBe(false)

    /* progress is monotonic and ends at 100% */
    for (let i = 1; i < progress.length; i++) expect(progress[i]).toBeGreaterThanOrEqual(progress[i - 1])
    expect(progress.at(-1)).toBe(1)
    expect(progress.length).toBeGreaterThan(3)

    /* OVC */
    const info = probe(result.outputPath)
    const videoStream = info.streams.find((s) => s.codec_type === 'video')!
    const audioStream = info.streams.find((s) => s.codec_type === 'audio')!
    expect(videoStream.codec_name).toBe('h264')
    expect(videoStream.pix_fmt).toBe('yuv420p')
    expect(videoStream.width).toBe(1080)
    expect(videoStream.height).toBe(1920)
    expect(videoStream.r_frame_rate).toBe('30/1')
    expect(audioStream.codec_name).toBe('aac')
    expect(audioStream.r_frame_rate).toBe('0/0')
    expect(faststart(result.outputPath)).toBe(true)
    // durations: 5s (landscape 6s, auto 5s) + 2 + 2 + 2 = 11s
    expect(result.durationSec).toBeGreaterThan(10.8)
    expect(result.durationSec).toBeLessThan(11.3)
    expect(meanVolume(result.outputPath)).toBeGreaterThan(-40)

    /* no temp leftovers */
    const tempEntries = fs.readdirSync(reopened.paths.tempDir)
    expect(tempEntries.filter((e) => e.startsWith('render-'))).toEqual([])
  }, 300_000)
})
