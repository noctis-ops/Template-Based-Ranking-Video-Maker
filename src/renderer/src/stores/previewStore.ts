import { create } from 'zustand'

export type PreviewMode = 'item' | 'full'

interface PreviewState {
  mode: PreviewMode
  playing: boolean
  time: number
  slotIndex: number
  fadeOpacity: number
  itemIndex: number
  setMode(mode: PreviewMode): void
  setPlaying(playing: boolean): void
  setTime(time: number): void
  setFromEngine(patch: { time: number; playing: boolean; slotIndex: number; fadeOpacity: number }): void
  setItemIndex(index: number): void
}

export const usePreviewStore = create<PreviewState>((set) => ({
  mode: 'full',
  playing: false,
  time: 0,
  slotIndex: 0,
  fadeOpacity: 1,
  itemIndex: 0,
  setMode: (mode) => set({ mode }),
  setPlaying: (playing) => set({ playing }),
  setTime: (time) => set({ time }),
  setFromEngine: (patch) => set(patch),
  setItemIndex: (index) => set({ itemIndex: index })
}))
