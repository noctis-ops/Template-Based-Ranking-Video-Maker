import type { ResolvedVideo } from '@shared/resolve'
import { slotAtTime, stageFadeOpacity } from '@shared/resolve'

export interface PreviewSnapshot {
  time: number
  playing: boolean
  slotIndex: number
  localTime: number
  fadeOpacity: number
  slotProgress: number
}

export interface PreviewMediaSource {
  /** rvm:// proxy url or null when the proxy is unavailable */
  url: string | null
  kind: 'video' | 'image'
  /** committed-in duration of the media for the current trim (used to detect drift) */
  duration: number
}

export interface PreviewEngineDeps {
  getResolved: () => ResolvedVideo | null
  getMedia: (index: number) => PreviewMediaSource | null
  /** two <video> elements used for gapless A/B switching */
  getVideo: (slot: 'A' | 'B') => HTMLVideoElement | null
  getMusic: () => HTMLAudioElement | null
  onUpdate: (snapshot: PreviewSnapshot) => void
  mode: () => 'item' | 'full'
  itemIndex: () => number
}

/**
 * §14 — real playback clock over the resolved timeline.
 * Plain class (no React), driven by requestAnimationFrame while playing.
 */
export class PreviewEngine {
  private playing = false
  private time = 0
  private raf = 0
  private lastFrame = 0
  private active: 'A' | 'B' = 'A'
  private listeners = new Set<(s: PreviewSnapshot) => void>()

  constructor(private readonly deps: PreviewEngineDeps) {}

  subscribe(cb: (s: PreviewSnapshot) => void): () => void {
    this.listeners.add(cb)
    cb(this.snapshot())
    return () => this.listeners.delete(cb)
  }

  get currentTime(): number {
    return this.time
  }

  get isPlaying(): boolean {
    return this.playing
  }

  snapshot(): PreviewSnapshot {
    const resolved = this.deps.getResolved()
    if (!resolved || !resolved.slots.length) {
      return { time: 0, playing: this.playing, slotIndex: 0, localTime: 0, fadeOpacity: 1, slotProgress: 0 }
    }
    const { index, local } = slotAtTime(resolved, this.time)
    const slot = resolved.slots[index]
    return {
      time: this.time,
      playing: this.playing,
      slotIndex: index,
      localTime: local,
      fadeOpacity: stageFadeOpacity(resolved, this.time),
      slotProgress: slot && slot.effectiveDuration > 0 ? Math.min(1, local / slot.effectiveDuration) : 0
    }
  }

  play(): void {
    if (this.playing) return
    this.playing = true
    this.lastFrame = performance.now()
    this.deps.getMusic()?.play().catch(() => undefined)
    this.raf = requestAnimationFrame(this.tick)
    this.emit()
  }

  pause(): void {
    this.playing = false
    cancelAnimationFrame(this.raf)
    this.deps.getMusic()?.pause()
    this.deps.getVideo('A')?.pause()
    this.deps.getVideo('B')?.pause()
    this.emit()
  }

  toggle(): void {
    if (this.playing) this.pause()
    else this.play()
  }

  seek(time: number): void {
    const resolved = this.deps.getResolved()
    if (!resolved) return
    const total = resolved.totalDuration
    this.time = Math.min(Math.max(0, time), Math.max(0, total - 1e-3))
    const { index } = slotAtTime(resolved, this.time)
    if (this.playing && this.deps.mode() === 'item' && index !== this.deps.itemIndex()) {
      this.time = resolved.slots[this.deps.itemIndex()]?.start ?? 0
    }
    this.syncVideos(true)
    this.syncMusic(true)
    this.emit()
  }

  seekSlot(index: number): void {
    const resolved = this.deps.getResolved()
    if (!resolved?.slots[index]) return
    this.seek(resolved.slots[index].start)
  }

  /** called when the resolved video content changes (edit, import, reorder) */
  invalidate(): void {
    const resolved = this.deps.getResolved()
    if (!resolved) return
    this.time = Math.min(this.time, Math.max(0, resolved.totalDuration - 1e-3))
    this.syncVideos(true)
    this.syncMusic(true)
    this.emit()
  }

  private tick = (now: number): void => {
    if (!this.playing) return
    const delta = Math.min(0.25, (now - this.lastFrame) / 1000)
    this.lastFrame = now
    const resolved = this.deps.getResolved()
    if (!resolved) {
      this.pause()
      return
    }
    const next = this.time + delta
    if (next >= resolved.totalDuration) {
      if (this.deps.mode() === 'item') {
        const index = Math.min(this.deps.itemIndex(), resolved.slots.length - 1)
        this.time = resolved.slots[index]?.start ?? 0
        this.syncVideos(true)
      } else {
        this.time = resolved.totalDuration
        this.pause()
        this.emit()
        return
      }
    } else {
      this.time = next
    }
    if (this.deps.mode() === 'item') {
      const { index } = slotAtTime(resolved, this.time)
      const itemIndex = this.deps.itemIndex()
      const item = resolved.slots[itemIndex]
      if (item && this.time >= item.start + item.effectiveDuration) {
        this.time = item.start
        this.syncVideos(true)
      } else if (index !== itemIndex && item) {
        this.time = item.start
      }
    }
    this.syncVideos(false)
    this.syncMusic(false)
    this.emit()
    this.raf = requestAnimationFrame(this.tick)
  }

  /** §14 — A/B switching keeps the gap between slots imperceptible. */
  private syncVideos(force: boolean): void {
    const resolved = this.deps.getResolved()
    if (!resolved) return
    const { index, local } = slotAtTime(resolved, this.time)
    const source = this.deps.getMedia(index)
    const activeA = this.active === 'A'
    const primary = this.deps.getVideo(activeA ? 'A' : 'B')
    const other = this.deps.getVideo(activeA ? 'B' : 'A')
    const currentSlot = resolved.slots[index]
    if (!source || !primary) {
      other?.pause()
      return
    }
    const expected = (currentSlot?.slot.trimStart ?? 0) + local
    if (source.kind === 'video') {
      if (primary.dataset.src !== (source.url ?? '')) {
        if (source.url) primary.src = source.url
        primary.dataset.src = source.url ?? ''
        primary.load()
      }
      primary.muted = currentSlot?.muted ?? true
      primary.volume = Math.min(1, (currentSlot?.volume ?? 1) * (currentSlot?.muted ? 0 : 1))
      const drift = Math.abs(primary.currentTime - expected)
      if (force || drift > 0.15) {
        try {
          primary.currentTime = expected
        } catch {
          /* metadata not ready yet */
        }
      }
      if (this.playing && primary.paused) void primary.play().catch(() => undefined)
      if (!this.playing && !primary.paused) primary.pause()
      primary.style.opacity = '1'
      other?.pause()
      if (other) other.style.opacity = '0'
    } else {
      primary.pause()
      other?.pause()
    }
  }

  private syncMusic(force: boolean): void {
    const resolved = this.deps.getResolved()
    const music = this.deps.getMusic()
    if (!resolved || !music) return
    const target = resolved.music
    if (!target.file) {
      music.pause()
      return
    }
    if (music.dataset.src !== target.file) {
      music.src = target.file
      music.dataset.src = target.file
      music.loop = target.loop
      music.load()
    }
    music.loop = target.loop
    music.volume = Math.max(0, Math.min(1, target.volume))
    const drift = Math.abs(music.currentTime - this.time)
    if (force || drift > 0.3) {
      try {
        music.currentTime = this.time
      } catch {
        /* not ready */
      }
    }
    if (this.playing) void music.play().catch(() => undefined)
    else music.pause()
    // §16 — music fades out over the configured window at the end
    if (target.fadeOutSec > 0) {
      const remaining = resolved.totalDuration - this.time
      const gain = remaining < target.fadeOutSec ? Math.max(0, remaining / target.fadeOutSec) : 1
      music.volume = Math.max(0, Math.min(1, target.volume * gain))
    }
  }

  private emit(): void {
    const snap = this.snapshot()
    for (const cb of this.listeners) cb(snap)
    this.deps.onUpdate(snap)
  }

  dispose(): void {
    this.pause()
    this.listeners.clear()
  }
}
