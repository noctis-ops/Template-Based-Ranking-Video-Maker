import { contextBridge, ipcRenderer } from 'electron'

/**
 * The overlay page's *entire* bridge: it can receive a spec and answer with a PNG.
 * No file system, no shell, no settings — the offscreen capture window holds the
 * smallest possible surface.
 */
const api = {
  onRender(cb: (req: { spec: unknown; inlineFonts: boolean }) => void): () => void {
    const listener = (_e: unknown, payload: { spec: unknown; inlineFonts: boolean }): void => cb(payload)
    ipcRenderer.on('overlay:render', listener)
    return () => ipcRenderer.removeListener('overlay:render', listener)
  },
  sendResult(reply: { ok: boolean; dataUrl?: string; error?: string }): void {
    ipcRenderer.send('overlay:result', reply)
  }
}

contextBridge.exposeInMainWorld('api', { overlay: api })
