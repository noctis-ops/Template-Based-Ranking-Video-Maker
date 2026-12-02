/** URL helpers for the read-only `rvm://` protocol (kept free of Electron imports). */
export const APP_SCHEME = 'rvm'

/**
 * URL layout — each segment is encoded individually so nested relative paths
 * (`assets/images/x.png`) and Arabic file names survive the round-trip.
 */
export function assetUrl(
  host: 'template' | 'video' | 'media' | 'font',
  parts: string[],
  version?: string
): string {
  const path = parts
    .filter((p) => p !== '')
    .map((p) =>
      p
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/')
    )
    .join('/')
  const suffix = version ? `?v=${encodeURIComponent(version)}` : ''
  return `${APP_SCHEME}://${host}/${path}${suffix}`
}

export const VIDEO_EXTENSIONS = ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi']
export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp']
