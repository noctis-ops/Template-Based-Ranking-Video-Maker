import { create } from 'zustand'
import type { Issue, MediaAsset, Slot, VideoInstance } from '@shared/schema'
import { validateInstance } from '@shared/validate'
import { resolveVideo, type ResolvedVideo } from '@shared/resolve'
import { api } from '../lib/api'
import { History } from '../lib/history'
import { debounce } from '../lib/debounce'
import { useAppStore, toastError } from './appStore'
import { useMediaStore } from './mediaStore'

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed'

export interface SlotMediaFacts {
  status: string
  durationSec?: number
  hasAudio?: boolean
  isHdr?: boolean
  proxyStatus?: string
  kind?: string
}

interface VideoState {
  instance: VideoInstance | null
  issues: Issue[]
  slotMedia: Record<string, SlotMediaFacts>
  saveState: SaveState
  lastSavedAt: string | null
  thumbUrl: string | null
  designOutdated: boolean
  templateExists: boolean
  selectedSlotId: string | null
  history: { canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }

  open(id: string): Promise<void>
  close(): void
  selectSlot(id: string | null): void
  mutate(fn: (draft: VideoInstance) => void, label: string, mergeKey?: string): void
  setSlots(slots: Slot[], label: string): void
  reorder(from: number, to: number): void
  moveSlot(index: number, delta: number): void
  reverse(): void
  addEmptySlot(): void
  removeSlot(index: number): void
  setSlot(index: number, patch: Partial<Slot>, label: string, mergeKey?: string): void
  assignMedia(keys: MediaAsset[], startIndex?: number): void
  replaceSlotMedia(index: number, asset: MediaAsset): void
  clearSlotMedia(index: number): void
  undo(): void
  redo(): void
  flushSave(): Promise<void>
  revalidate(): Promise<void>
  updateDesign(): Promise<void>
  rename(name: string): Promise<void>
  resolved(): ResolvedVideo | null
}

let history: History<VideoInstance> | null = null

const persist = debounce((instance: VideoInstance) => {
  const store = useVideoStore.getState()
  if (!store.instance) return
  useVideoStore.setState({ saveState: 'saving' })
  void api.videos
    .autosave(instance)
    .then((res) => {
      if (res.ok) {
        useVideoStore.setState({ saveState: 'saved', lastSavedAt: res.data?.savedAt ?? new Date().toISOString() })
      } else {
        useVideoStore.setState({ saveState: 'failed' })
      }
    })
    .catch(() => useVideoStore.setState({ saveState: 'failed' }))
}, 450)

function refreshHistory(): void {
  const snap = history?.snapshot()
  useVideoStore.setState({
    history: {
      canUndo: snap?.canUndo ?? false,
      canRedo: snap?.canRedo ?? false,
      undoLabel: snap?.undoLabel ?? null,
      redoLabel: snap?.redoLabel ?? null
    }
  })
}

function clone(v: VideoInstance): VideoInstance {
  return JSON.parse(JSON.stringify(v)) as VideoInstance
}

function mediaLookup(instance: VideoInstance, facts: Record<string, SlotMediaFacts>): Record<string, { durationSec: number }> {
  const out: Record<string, { durationSec: number }> = {}
  for (const slot of instance.slots) {
    if (!slot.media) continue
    const f = facts[slot.media.assetKey]
    if (f?.durationSec !== undefined) out[slot.media.assetKey] = { durationSec: f.durationSec }
  }
  return out
}

export const useVideoStore = create<VideoState>((set, get) => ({
  instance: null,
  issues: [],
  slotMedia: {},
  saveState: 'idle',
  lastSavedAt: null,
  thumbUrl: null,
  designOutdated: false,
  templateExists: true,
  selectedSlotId: null,
  history: { canUndo: false, canRedo: false, undoLabel: null, redoLabel: null },

  open: async (id) => {
    const res = await api.videos.open(id)
    if (!res.ok || !res.data) throw new Error(res.error?.message ?? 'The video could not be opened.')
    const { instance, issues, designOutdated, templateExists } = res.data
    history = new History(clone(instance))
    set({
      instance,
      issues,
      saveState: 'idle',
      lastSavedAt: instance.updatedAt,
      designOutdated,
      templateExists,
      selectedSlotId: instance.slots[0]?.id ?? null,
      thumbUrl: null
    })
    refreshHistory()
    await get().revalidate()
  },

  close: () => {
    persist.flush()
    history = null
    set({ instance: null, issues: [], selectedSlotId: null })
  },

  selectSlot: (id) => set({ selectedSlotId: id }),

  mutate: (fn, label, mergeKey) => {
    const current = get().instance
    if (!current) return
    const next = clone(current)
    fn(next)
    next.updatedAt = new Date().toISOString()
    history?.push(clone(next), label, mergeKey)
    set({ instance: next, saveState: 'saving' })
    refreshHistory()
    void get().revalidate()
    persist(next)
  },

  setSlots: (slots, label) => {
    get().mutate((draft) => {
      draft.slots = slots
    }, label)
  },

  reorder: (from, to) => {
    if (from === to) return
    get().mutate((draft) => {
      const [moved] = draft.slots.splice(from, 1)
      draft.slots.splice(to, 0, moved)
    }, 'Reorder slots')
  },

  moveSlot: (index, delta) => {
    const to = index + delta
    const inst = get().instance
    if (!inst || to < 0 || to >= inst.slots.length) return
    get().reorder(index, to)
  },

  reverse: () => {
    get().mutate((draft) => {
      draft.slots.reverse()
    }, 'Reverse order')
  },

  addEmptySlot: () => {
    const inst = get().instance
    if (!inst) return
    if (inst.slots.length >= inst.design.slots.maxCount) {
      useAppStore.getState().toast({
        kind: 'warning',
        message: `This template allows at most ${inst.design.slots.maxCount} slots.`
      })
      return
    }
    get().mutate((draft) => {
      draft.slots.push({
        id: `slot_${Math.random().toString(36).slice(2, 10)}`,
        media: null,
        trimStart: 0,
        duration: null,
        title: '',
        subtitle: '',
        rankLabel: null,
        fit: null,
        crop: { x: 0.5, y: 0.5 },
        audio: { muted: null, volume: null },
        transitionIn: 'inherit'
      })
    }, 'Add slot')
  },

  removeSlot: (index) => {
    const inst = get().instance
    if (!inst) return
    if (inst.slots.length <= inst.design.slots.minCount) {
      useAppStore.getState().toast({
        kind: 'warning',
        message: `This template requires at least ${inst.design.slots.minCount} slot(s).`
      })
      return
    }
    get().mutate((draft) => {
      draft.slots.splice(index, 1)
    }, 'Remove slot')
    const left = get().instance?.slots
    if (left && !left.some((s) => s.id === get().selectedSlotId)) {
      set({ selectedSlotId: left[Math.min(index, left.length - 1)]?.id ?? null })
    }
  },

  setSlot: (index, patch, label, mergeKey) => {
    get().mutate((draft) => {
      draft.slots[index] = { ...draft.slots[index], ...patch }
    }, label, mergeKey)
  },

  /** §13 — fill empty slots in order, adding slots up to maxCount. */
  assignMedia: (assets, startIndex) => {
    const inst = get().instance
    if (!inst) return
    const maxCount = inst.design.slots.maxCount
    get().mutate((draft) => {
      let cursor = startIndex ?? draft.slots.findIndex((s) => !s.media)
      if (cursor < 0) cursor = draft.slots.length
      for (const asset of assets) {
        while (cursor < draft.slots.length && draft.slots[cursor].media) cursor++
        if (cursor >= maxCount) break
        if (cursor >= draft.slots.length) {
          draft.slots.push({
            id: `slot_${Math.random().toString(36).slice(2, 10)}`,
            media: null,
            trimStart: 0,
            duration: null,
            title: '',
            subtitle: '',
            rankLabel: null,
            fit: null,
            crop: { x: 0.5, y: 0.5 },
            audio: { muted: null, volume: null },
            transitionIn: 'inherit'
          })
        }
        draft.slots[cursor] = {
          ...draft.slots[cursor],
          media: { path: asset.sourcePath, kind: asset.kind, assetKey: asset.key },
          trimStart: 0,
          crop: { x: 0.5, y: 0.5 }
        }
        cursor++
      }
    }, assets.length > 1 ? 'Import media' : 'Assign media')
    void get().revalidate()
  },

  /** §10.3 — Replace keeps text/rank/audio/transition, resets trim + crop. */
  replaceSlotMedia: (index, asset) => {
    get().mutate((draft) => {
      const slot = draft.slots[index]
      draft.slots[index] = {
        ...slot,
        media: { path: asset.sourcePath, kind: asset.kind, assetKey: asset.key },
        trimStart: 0,
        crop: { x: 0.5, y: 0.5 }
      }
    }, 'Replace media')
    void get().revalidate()
  },

  clearSlotMedia: (index) => {
    get().mutate((draft) => {
      draft.slots[index] = { ...draft.slots[index], media: null, trimStart: 0 }
    }, 'Remove media')
  },

  undo: () => {
    const next = history?.undo()
    if (!next) return
    set({ instance: next, saveState: 'saving' })
    refreshHistory()
    void get().revalidate()
    persist(next)
  },

  redo: () => {
    const next = history?.redo()
    if (!next) return
    set({ instance: next, saveState: 'saving' })
    refreshHistory()
    void get().revalidate()
    persist(next)
  },

  flushSave: async () => {
    persist.flush()
    const inst = get().instance
    if (!inst) return
    const res = await api.videos.autosave(inst)
    set({
      saveState: res.ok ? 'saved' : 'failed',
      lastSavedAt: res.ok ? (res.data?.savedAt ?? new Date().toISOString()) : get().lastSavedAt
    })
  },

  revalidate: async () => {
    const inst = get().instance
    if (!inst) return
    const res = await api.media.checkSlots(inst.slots)
    const facts = (res.ok ? res.data : {}) ?? {}
    set({ slotMedia: facts })
    const issues = validateInstance(inst, {
      media: facts as never,
      forPreview: true
    })
    set({ issues })
  },

  updateDesign: async () => {
    const inst = get().instance
    if (!inst) return
    const res = await api.videos.updateDesign(inst.id)
    if (!res.ok || !res.data) {
      toastError(new Error(res.error?.message ?? 'Could not update the design.'))
      return
    }
    history = new History(clone(res.data.instance))
    set({ instance: res.data.instance, designOutdated: false, templateExists: true })
    refreshHistory()
    await get().revalidate()
    useAppStore.getState().toast({ kind: 'success', message: 'Design updated from the template.' })
  },

  rename: async (name) => {
    const inst = get().instance
    if (!inst) return
    const res = await api.videos.rename(inst.id, name)
    if (!res.ok) {
      toastError(new Error('Could not rename the video.'))
      return
    }
    set({ instance: { ...inst, name } })
  },

  resolved: () => {
    const inst = get().instance
    if (!inst) return null
    return resolveVideo(inst, mediaLookup(inst, get().slotMedia))
  }
}))

export function mediaFactsFor(assetKey: string): SlotMediaFacts | undefined {
  return useVideoStore.getState().slotMedia[assetKey]
}

export function mediaAssetFor(assetKey: string): MediaAsset | null {
  return useMediaStore.getState().assets[assetKey] ?? null
}
