import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { OverlaySpec } from '@shared/overlaySpec'
import { drawSpec, type ImageLoader } from '@shared/previewDraw'
import { installFonts } from '../lib/fonts'

/**
 * Export-time overlay page (§15.2).
 *
 * `services/overlayCapture.ts` loads this page in a hidden offscreen window and
 * posts the **same** `OverlaySpec` the preview uses. The spec is drawn with the
 * exact drawing code the PNG rasterizer uses (`drawSpec`) onto a real canvas
 * inside Chromium, and the canvas is answered back as a transparent PNG.
 *
 * Consequence: the exported overlay is produced by Chromium's own text engine
 * (shaping, bidi, fonts) and cannot drift from what the user saw.
 */

interface RenderRequest {
  spec: OverlaySpec
  inlineFonts: boolean
}

interface Reply {
  ok: boolean
  dataUrl?: string
  error?: string
}

const bridge = window as unknown as {
  api?: {
    overlay: {
      onRender(cb: (req: RenderRequest) => void): () => void
      sendResult(reply: Reply): void
    }
  }
}

/** Chromium image loader for the shared drawing routine. */
const browserImageLoader: ImageLoader = (src) =>
  new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

function OverlayPage(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [fontsReady, setFontsReady] = useState(false)

  useEffect(() => {
    installFonts()
    void document.fonts.ready.then(() => setFontsReady(true))
  }, [])

  useEffect(() => {
    const api = bridge.api
    if (!api?.overlay) return
    return api.overlay.onRender((req) => {
      void (async () => {
        const api2 = bridge.api
        if (!api2?.overlay) return
        try {
          await document.fonts.ready
          await nextFrame()
          await nextFrame()
          let canvas = canvasRef.current
          if (!canvas || canvas.width !== req.spec.width || canvas.height !== req.spec.height) {
            canvas = document.createElement('canvas')
            canvas.width = req.spec.width
            canvas.height = req.spec.height
            canvasRef.current = canvas
            document.body.appendChild(canvas)
          }
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new Error('no 2d context')
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          await drawSpec(ctx, req.spec, browserImageLoader)
          api2.overlay.sendResult({ ok: true, dataUrl: canvas.toDataURL('image/png') })
        } catch (err) {
          api2.overlay.sendResult({ ok: false, error: err instanceof Error ? err.message : String(err) })
        }
      })()
    })
  }, [fontsReady])

  return <div style={{ position: 'absolute', inset: 0, background: 'transparent' }} />
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<OverlayPage />)
