import { app, BrowserWindow, dialog, Menu, session } from 'electron'
import path from 'node:path'
import { Workspace } from './services/workspace'
import { registerScheme, handleProtocol } from './services/protocol'
import { registerIpc } from './ipc'
import { captureOverlay, configureOverlayCapture, disposeOverlayCapture } from './services/overlayCapture'
import type { MediaAsset } from '@shared/schema'

const isDev = !app.isPackaged
const rendererDevUrl = process.env.ELECTRON_RENDERER_URL

registerScheme()

let workspace: Workspace | null = null
let mainWindow: BrowserWindow | null = null
let renderBusy = false
let quitting = false

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
}

function resourcesRoot(): string {
  return app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'resources')
}

function send(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload)
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1280,
    minHeight: 800,
    backgroundColor: '#0b0b12',
    show: false,
    title: 'Ranking Video Maker',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())

  // §26 — no navigation, no popups, no external protocol handlers
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = rendererDevUrl ?? ''
    if (!devUrl || !url.startsWith(devUrl)) event.preventDefault()
  })

  mainWindow.on('close', (event) => {
    if (renderBusy && !quitting) {
      const choice = dialog.showMessageBoxSync(mainWindow!, {
        type: 'warning',
        buttons: ['Cancel export and exit', 'Keep exporting'],
        defaultId: 1,
        cancelId: 1,
        title: 'Export in progress',
        message: 'An export is still running.',
        detail: 'Closing now cancels the export and removes its partial files.'
      })
      if (choice === 0) {
        void workspace?.cancelRender(workspace.render.currentJobId ?? '')
        workspace?.settings.markCleanExit()
        quitting = true
        app.quit()
      }
      event.preventDefault()
      return
    }
    workspace?.settings.markCleanExit()
  })

  if (rendererDevUrl) void mainWindow.loadURL(rendererDevUrl)
  else void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
}

/** §26 — strict CSP; in dev the Vite websocket/HMR is allowed. */
function installCsp(): void {
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${isDev ? "'unsafe-inline' 'unsafe-eval'" : "'self'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: rvm:",
    "media-src 'self' rvm: blob:",
    "font-src 'self' data: rvm:",
    `connect-src 'self' rvm: ${isDev ? 'ws://localhost:* http://localhost:*' : ''}`,
    "object-src 'none'",
    "frame-src 'none'"
  ].join('; ')
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
      }
    })
  })
  // no network access at all outside dev
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url
    const allowed =
      url.startsWith('rvm:') ||
      url.startsWith('file:') ||
      url.startsWith('devtools:') ||
      url.startsWith('blob:') ||
      url.startsWith('data:') ||
      (isDev && (url.startsWith('http://localhost') || url.startsWith('ws://localhost')))
    callback({ cancel: !allowed })
  })
}

function buildMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        { role: 'quit' },
        { type: 'separator' },
        { role: 'toggleDevTools' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

app.whenReady().then(() => {
  workspace = new Workspace({
    userData: app.getPath('userData'),
    resourcesDir: resourcesRoot(),
    isPackaged: app.isPackaged,
    version: app.getVersion(),
    shell: {
      trashItem: async (p: string) => {
        const { shell } = require('electron') as typeof import('electron')
        await shell.trashItem(p)
      },
      openPath: (p: string) => shellOpen(p),
      showItemInFolder: (p: string) => {
        const { shell } = require('electron') as typeof import('electron')
        shell.showItemInFolder(p)
      }
    },
    onMediaUpdated: (asset: MediaAsset) => send('media:updated', asset)
  })

  if (!workspace.isValidDataDir()) {
    dialog.showErrorBox(
      'Data folder is not writable',
      `Ranking Video Maker could not write to:\n${workspace.paths.dataDir}\n\nCheck the folder permissions or free space and start the app again.`
    )
    app.quit()
    return
  }

  installCsp()
  handleProtocol(
    {
      templatesDir: workspace.paths.templatesDir,
      videosDir: workspace.paths.videosDir,
      mediaCacheDir: workspace.paths.mediaCacheDir,
      fontsDir: workspace.paths.fontsDir
    },
    isDev
  )
  buildMenu()

  registerIpc({
    workspace,
    logger: workspace.logger,
    isDev,
    onBusyChange: (busy) => {
      renderBusy = busy
    }
  })

  // §15.2 — the export overlay is captured from Chromium, so configure the hidden
  // overlay page before any render can start.
  configureOverlayCapture({
    rendererTarget: rendererDevUrl
      ? { url: `${rendererDevUrl.replace(/\/$/, '')}/overlay.html` }
      : { file: path.join(__dirname, '../renderer/overlay.html') },
    preload: path.join(__dirname, '../preload/overlay.js')
  })
  workspace.setOverlayCapture((spec, onFallback) => captureOverlay(spec, onFallback))

  workspace.settings.markRunning()
  workspace.refreshFfmpeg()
  createWindow()

  mainWindow?.webContents.once('did-finish-load', () => {
    const result = workspace!.bootCleanup()
    if (result.interruptedRenders.length) {
      send('app:recovery', { interruptedRenders: result.interruptedRenders })
    }
    const settings = workspace!.settings.get()
    if (!settings.cleanExit && settings.lastOpened) {
      send('app:recovery', { resume: settings.lastOpened })
    }
  })

  process.on('uncaughtException', (err) => {
    workspace?.logger.error('uncaught', err.message, err.stack)
    dialog.showErrorBox('Something went wrong', `${err.message}\n\nDetails were written to the app log.`)
  })
  process.on('unhandledRejection', (reason) => {
    workspace?.logger.error('unhandled-rejection', String(reason))
  })

  app.on('will-quit', () => {
  disposeOverlayCapture()
})

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

async function shellOpen(p: string): Promise<string> {
  const { shell } = require('electron') as typeof import('electron')
  return shell.openPath(p)
}

app.on('window-all-closed', () => {
  workspace?.settings.markCleanExit()
  workspace?.logger.close()
  app.quit()
})

