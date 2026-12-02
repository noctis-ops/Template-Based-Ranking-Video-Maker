import fs from 'node:fs'
import path from 'node:path'
import { protocol } from 'electron'
import { APP_SCHEME, VIDEO_EXTENSIONS, IMAGE_EXTENSIONS } from './assetUrl'

export { APP_SCHEME }

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json'
}

export interface ProtocolRoots {
  templatesDir: string
  videosDir: string
  mediaCacheDir: string
  fontsDir: string
}

/** Must be called before `app.whenReady()` (privileged scheme registration). */
export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
    }
  ])
}

/**
 * §26 — read-only file protocol for the renderer, restricted to fixed roots.
 * User source media is never served: only template/instance assets, the media
 * cache (thumbnails/proxies) and bundled fonts.
 */
export function handleProtocol(roots: ProtocolRoots, isDev: boolean): void {
  protocol.handle(APP_SCHEME, async (request) => {
    try {
      const url = new URL(request.url)
      const host = url.hostname
      const segments = decodeURIComponent(url.pathname).split('/').filter(Boolean)
      const rel = segments.join('/')
      if (rel.includes('..') || rel.includes('\0')) return new Response('Forbidden', { status: 403 })

      let filePath: string
      if (host === 'template') {
        filePath = path.join(roots.templatesDir, rel)
      } else if (host === 'video') {
        filePath = path.join(roots.videosDir, rel)
      } else if (host === 'media') {
        filePath = path.join(roots.mediaCacheDir, rel)
      } else if (host === 'font') {
        filePath = path.join(roots.fontsDir, rel)
      } else if (host === 'app' && isDev) {
        filePath = path.join(process.cwd(), rel)
      } else {
        return new Response('Not found', { status: 404 })
      }

      const resolved = path.resolve(filePath)
      const allowed = [roots.templatesDir, roots.videosDir, roots.mediaCacheDir, roots.fontsDir].map((r) =>
        path.resolve(r)
      )
      if (!allowed.some((root) => resolved === root || resolved.startsWith(root + path.sep))) {
        return new Response('Forbidden', { status: 403 })
      }
      const stat = fs.existsSync(resolved) ? fs.statSync(resolved) : null
      if (!stat || !stat.isFile()) return new Response('Not found', { status: 404 })

      const ext = path.extname(resolved).toLowerCase()
      // only media/asset types may be served through this protocol
      if (!MIME[ext] && ext !== '.mkv') return new Response('Unsupported', { status: 415 })
      const type = MIME[ext] ?? 'application/octet-stream'
      const range = request.headers.get('range')
      const data = await fs.promises.readFile(resolved)
      if (range) {
        const m = /bytes=(\d*)-(\d*)/.exec(range)
        if (m) {
          const start = m[1] ? Number(m[1]) : 0
          const end = m[2] ? Number(m[2]) : data.length - 1
          const chunk = data.subarray(start, Math.min(end + 1, data.length))
          const body = new Uint8Array(chunk)
          return new Response(body, {
            status: 206,
            headers: {
              'Content-Type': type,
              'Content-Range': `bytes ${start}-${end}/${data.length}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': String(chunk.length),
              'Cache-Control': 'no-cache'
            }
          })
        }
      }
      return new Response(new Uint8Array(data), {
        status: 200,
        headers: {
          'Content-Type': type,
          'Content-Length': String(data.length),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-cache'
        }
      })
    } catch {
      return new Response('Error', { status: 500 })
    }
  })
}

export function mediaTypeAllowed(ext: string): boolean {
  const e = ext.toLowerCase()
  return VIDEO_EXTENSIONS.includes(e) || IMAGE_EXTENSIONS.includes(e)
}
