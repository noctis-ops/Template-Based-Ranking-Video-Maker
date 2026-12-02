import { create } from 'zustand'
import type { MediaAsset } from '@shared/schema'
import { api } from '../lib/api'

interface MediaState {
  assets: Record<string, MediaAsset>
  /** assetKey → rvm:// url */
  thumbUrls: Record<string, string>
  proxyUrls: Record<string, string>
  loading: Set<string>
  upsert(asset: MediaAsset): Promise<void>
  refresh(key: string): Promise<void>
  loadMany(keys: string[]): Promise<void>
  get(key: string): MediaAsset | null
}

export const useMediaStore = create<MediaState>((set, get) => ({
  assets: {},
  thumbUrls: {},
  proxyUrls: {},
  loading: new Set<string>(),

  upsert: async (asset) => {
    const thumbUrl = await api.media.thumbUrl(asset.key)
    const proxyUrl = await api.media.proxyUrl(asset.key)
    set({
      assets: { ...get().assets, [asset.key]: asset },
      thumbUrls: { ...get().thumbUrls, [asset.key]: `${thumbUrl}?v=${asset.mtimeMs}` },
      proxyUrls: { ...get().proxyUrls, [asset.key]: `${proxyUrl}?v=${asset.mtimeMs}` }
    })
  },

  refresh: async (key) => {
    const res = await api.media.get(key)
    if (res.ok && res.data) await get().upsert(res.data)
  },

  loadMany: async (keys) => {
    const missing = keys.filter((k) => k && !get().assets[k])
    for (const key of missing) {
      const res = await api.media.get(key)
      if (res.ok && res.data) await get().upsert(res.data)
    }
  },

  get: (key) => get().assets[key] ?? null
}))

export function subscribeMediaEvents(): () => void {
  return api.media.onUpdated((asset) => {
    void useMediaStore.getState().upsert(asset as MediaAsset)
  })
}
