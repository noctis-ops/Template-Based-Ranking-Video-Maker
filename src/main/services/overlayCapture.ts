import path from 'node:path'
import { BrowserWindow } from 'electron'
import type { OverlaySpec } from '@shared/overlaySpec'
import { describePng, rasterizeWithAlphaFallback } from './rasterizer'

/**
 * §15.2 — the export overlay is produced by **Chromium itself**: the same
 * OverlayStage that renders the preview is loaded into a hidden, offscreen window,
 * handed the identical `OverlaySpec`, and captured with transparency.
 *
 * The PNG is verified (dimensions + real alpha). Anything that goes wrong — no
 * window, a crash, a timeout, a lost alpha channel — falls back to the Skia
 * rasterizer, which draws the same ops with the same numbers, so an export can
 * never be blocked by the capture path.
 */

export interface CaptureOptions {
  /** renderer entry for the overlay page (dev URL or built file) */
  rendererTarget: { url: string } | { file: string }
  /** preload that exposes `window.api.overlay` to the capture page */
  preload: string
  inlineFonts?: boolean
  timeoutMs?: number
}

const CAPTURE_TIMEOUT = 15_000

let overlayWindow: BrowserWindow | null = null
let overlayTarget: CaptureOptions['rendererTarget'] | null = null
let overlayPreload: string | null = null
let inlineFonts = false
/** Serialise captures: one hidden window, one job at a time. */
let queue: Promise<unknown> = Promise.resolve()

export function configureOverlayCapture(opts: CaptureOptions): void {
  overlayTarget = opts.rendererTarget
  overlayPreload = opts.preload
  inlineFonts = Boolean(opts.inlineFonts)
}

/** Close the hidden window (app shutdown). */
export function disposeOverlayCapture(): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.destroy()
  overlayWindow = null
}

function ensureWindow(): BrowserWindow {
  if (overlayWindow && !overlayWindow.isDestroyed()) return overlayWindow
  if (!overlayTarget || !overlayPreload) throw new Error('overlay capture is not configured')
  const win = new BrowserWindow({
    show: false,
    width: 200,
    height: 200,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: {
      offscreen: true,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      // the smallest possible bridge: receive a spec, answer with a PNG
      preload: overlayPreload,
      spellcheck: false
    }
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.on('render-process-gone', () => {
    if (overlayWindow === win) {
      overlayWindow = null
      if (!win.isDestroyed()) win.destroy()
    }
  })
  overlayWindow = win
  return win
}

async function loadOverlayPage(win: BrowserWindow): Promise<void> {
  if (!overlayTarget) throw new Error('overlay capture is not configured')
  const target = 'url' in overlayTarget ? overlayTarget.url : `file://${overlayTarget.file.replace(/\\/g, '/')}`
  await win.loadURL(target)
}

interface CaptureReply {
  ok: boolean
  dataUrl?: string
  error?: string
}

/** Post the spec and wait for the page to hand back the captured PNG. */
function captureInPage(win: BrowserWindow, spec: OverlaySpec): Promise<CaptureReply> {
  return new Promise<CaptureReply>((resolve) => {
    const timer = setTimeout(() => {
      win.webContents.removeListener('ipc-message', onMessage)
      resolve({ ok: false, error: 'capture timed out' })
    }, CAPTURE_TIMEOUT)
    const onMessage = (_e: unknown, channel: string, payload: CaptureReply): void => {
      if (channel !== 'overlay:result') return
      clearTimeout(timer)
      win.webContents.removeListener('ipc-message', onMessage)
      resolve(payload ?? { ok: false, error: 'empty reply' })
    }
    win.webContents.on('ipc-message', onMessage)
    win.webContents.send('overlay:render', { spec, inlineFonts })
  })
}

function decodeDataUrl(dataUrl: string): Buffer {
  const comma = dataUrl.indexOf(',')
  if (comma < 0) throw new Error('malformed data url')
  return Buffer.from(dataUrl.slice(comma + 1), 'base64')
}

/**
 * Capture one overlay PNG through Chromium. Throws when the capture is unusable,
 * so the caller can fall back to Skia.
 */
async function captureWithChromium(spec: OverlaySpec): Promise<Buffer> {
  const win = ensureWindow()
  const loaded = win.webContents.getURL()
  if (!loaded || loaded === 'about:blank') await loadOverlayPage(win)
  win.webContents.setZoomFactor(1)
  const reply = await captureInPage(win, spec)
  if (!reply.ok || !reply.dataUrl) throw new Error(reply.error ?? 'capture failed')
  const png = decodeDataUrl(reply.dataUrl)
  const stats = await describePng(png)
  if (stats.width !== spec.width || stats.height !== spec.height) {
    throw new Error(`capture size ${stats.width}×${stats.height} != ${spec.width}×${spec.height}`)
  }
  if (!stats.hasAlpha) throw new Error('capture lost its alpha channel')
  return png
}

/**
 * Render a spec for the renderer: Chromium first (Preview == Export by
 * construction), Skia as the documented fallback (`E_RASTERIZE_FAILED` path).
 */
export async function captureOverlay(
  spec: OverlaySpec,
  onFallback?: (reason: string) => void
): Promise<{ png: Buffer; via: 'chromium' | 'skia' }> {
  const job = queue.then(async () => {
    if (overlayTarget) {
      try {
        return { png: await captureWithChromium(spec), via: 'chromium' as const }
      } catch (err) {
        onFallback?.(err instanceof Error ? err.message : String(err))
      }
    }
    return { png: await rasterizeWithAlphaFallback(spec), via: 'skia' as const }
  })
  // keep the chain alive even when this job rejects
  queue = job.catch(() => undefined)
  return job
}

/** Absolute path helper for the built overlay page (packaged app). */
export function overlayPagePath(rendererDir: string): string {
  return path.join(rendererDir, 'overlay.html')
}
