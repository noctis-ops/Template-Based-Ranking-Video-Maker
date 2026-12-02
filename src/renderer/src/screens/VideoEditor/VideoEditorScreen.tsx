import { useEffect, useMemo, useState } from 'react'
import { resolveVideo } from '@shared/resolve'
import { useVideoStore } from '../../stores/videoStore'
import { useMediaStore, subscribeMediaEvents } from '../../stores/mediaStore'
import { useExportStore } from '../../stores/exportStore'
import { useAppStore, toastError } from '../../stores/appStore'
import { api } from '../../lib/api'
import { SlotList } from './SlotList'
import { SlotProperties } from './SlotProperties'
import { VideoSettings } from './VideoSettings'
import { PreviewPanel } from './PreviewPanel'
import { ExportDialog } from '../../components/export/ExportDialog'
import { Button, Modal, Pill, Tabs } from '../../components/ui/primitives'
import { HistoryButtons, useHistoryShortcuts } from '../../components/common/HistoryButtons'
import { IssuesButton, IssuesPanel } from '../../components/common/IssuesPanel'
import { bindShortcut } from '../../lib/keyboard'

export function VideoEditorScreen({ id }: { id: string }): React.JSX.Element {
  const store = useVideoStore()
  const navigate = useAppStore((s) => s.navigate)
  const toast = useAppStore((s) => s.toast)
  const ffmpegOk = useAppStore((s) => s.info?.ffmpeg.ok ?? false)
  const [tab, setTab] = useState<'slot' | 'video'>('slot')
  const [issuesOpen, setIssuesOpen] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [updateDesignOpen, setUpdateDesignOpen] = useState(false)
  const [dropOverStage, setDropOverStage] = useState(false)
  const exportStore = useExportStore()

  useEffect(() => {
    let cancelled = false
    void store.open(id).catch((err: Error) => !cancelled && setLoadError(err.message))
    const offMedia = subscribeMediaEvents()
    return () => {
      cancelled = true
      offMedia()
      void useVideoStore.getState().flushSave()
      useVideoStore.getState().close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useHistoryShortcuts(store.undo, store.redo)

  useEffect(() => {
    const offSpace = bindShortcut({
      key: ' ',
      handler: () => {
        const button = document.querySelector<HTMLButtonElement>('button[title^="Play"], button[title^="Pause"]')
        button?.click()
      }
    })
    const offExport = bindShortcut({
      key: 'e',
      ctrl: true,
      handler: () => {
        const instance = useVideoStore.getState().instance
        if (instance && !useExportStore.getState().open) void useExportStore.getState().openDialog(instance)
      }
    })
    const offSave = bindShortcut({
      key: 's',
      ctrl: true,
      handler: () => void useVideoStore.getState().flushSave()
    })
    return () => {
      offSpace()
      offExport()
      offSave()
    }
  }, [])

  useEffect(() => exportStore.attachEvents(), [])

  // autosave on window close / unload
  useEffect(() => {
    const handler = (): void => {
      void useVideoStore.getState().flushSave()
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])

  const instance = store.instance
  const slotMedia = store.slotMedia

  const resolved = useMemo(() => {
    if (!instance) return null
    const media: Record<string, { durationSec: number }> = {}
    for (const slot of instance.slots) {
      if (!slot.media) continue
      const facts = slotMedia[slot.media.assetKey]
      if (facts?.durationSec !== undefined) media[slot.media.assetKey] = { durationSec: facts.durationSec }
    }
    return resolveVideo(instance, media)
  }, [instance, slotMedia])

  const pendingMedia = useMemo(
    () => Object.values(store.slotMedia).some((facts) => facts.proxyStatus === 'pending'),
    [store.slotMedia]
  )

  const importFiles = async (filePaths: string[], slotIndex?: number): Promise<void> => {
    if (!filePaths.length) return
    const current = useVideoStore.getState().instance
    if (!current) return
    const res = await api.media.importPaths(filePaths)
    if (!res.ok) {
      toastError(new Error(res.error?.message ?? 'Import failed.'))
      return
    }
    const assets = res.data?.assets ?? []
    const rejected = res.data?.rejected ?? []
    for (const reject of rejected) {
      toast({ kind: 'error', message: reject.message, detail: reject.path, loggable: true })
    }
    if (!assets.length) return
    for (const asset of assets) await useMediaStore.getState().upsert(asset)
    if (slotIndex !== undefined && assets.length === 1) {
      useVideoStore.getState().replaceSlotMedia(slotIndex, assets[0])
    } else {
      useVideoStore.getState().assignMedia(assets)
    }
    const slotIds = useVideoStore.getState().instance?.slots ?? []
    const indexOfSlot = slotIndex ?? Math.max(0, slotIds.length - assets.length)
    useVideoStore.getState().selectSlot(slotIds[indexOfSlot]?.id ?? slotIds[0]?.id ?? null)
    toast({
      kind: 'success',
      message: assets.length > 1 ? `${assets.length} clips added.` : 'Clip added.'
    })
  }

  const importDialog = async (slotIndex?: number): Promise<void> => {
    const res = await api.media.importDialog()
    if (!res.ok) {
      toastError(new Error(res.error?.message ?? 'Import failed.'))
      return
    }
    const assets = res.data?.assets ?? []
    for (const reject of res.data?.rejected ?? []) {
      toast({ kind: 'error', message: reject.message, detail: reject.path, loggable: true })
    }
    if (!assets.length) return
    for (const asset of assets) await useMediaStore.getState().upsert(asset)
    if (slotIndex !== undefined && assets.length === 1) {
      useVideoStore.getState().replaceSlotMedia(slotIndex, assets[0])
    } else {
      useVideoStore.getState().assignMedia(assets)
    }
    toast({ kind: 'success', message: assets.length > 1 ? `${assets.length} clips added.` : 'Clip added.' })
  }

  const dropFiles = async (files: File[], slotIndex?: number): Promise<void> => {
    const paths: string[] = []
    for (const file of files) {
      const p = window.api?.pathForFile?.(file)
      if (p) paths.push(p)
    }
    if (!paths.length) {
      toast({ kind: 'error', message: 'Could not read the dropped files. Use “Add videos” instead.' })
      return
    }
    await importFiles(paths, slotIndex)
  }

  if (loadError) {
    return (
      <div className="screen">
        <div className="topbar">
          <Button onClick={() => navigate({ name: 'home' })}>◄ Home</Button>
          <div className="title">Video could not be opened</div>
        </div>
        <div className="center-fill" style={{ flexDirection: 'column', gap: 12, padding: 30, textAlign: 'center' }}>
          <div>{loadError}</div>
          <Button onClick={() => navigate({ name: 'home' })}>Back to Home</Button>
        </div>
      </div>
    )
  }

  if (!instance) {
    return (
      <div className="screen">
        <div className="center-fill">
          <span className="spinner" /> Loading video…
        </div>
      </div>
    )
  }

  const selectedIndex = Math.max(0, instance.slots.findIndex((s) => s.id === store.selectedSlotId))
  const saveIndicator =
    store.saveState === 'saving' ? (
      <Pill>Saving…</Pill>
    ) : store.saveState === 'failed' ? (
      <Pill kind="bad">Save failed</Pill>
    ) : (
      <Pill kind="good">Saved</Pill>
    )

  return (
    <div className="screen">
      <div className="topbar">
        <Button onClick={() => navigate({ name: 'home' })}>◄ Home</Button>
        <div className="title" title={instance.name}>
          {instance.name}
        </div>
        <HistoryButtons history={store.history} onUndo={store.undo} onRedo={store.redo} />
        <div className="meta">
          {saveIndicator}
          {pendingMedia && <Pill kind="warn">Preparing previews…</Pill>}
          {store.designOutdated && (
            <Button size="sm" onClick={() => setUpdateDesignOpen(true)} title="The template has a newer design">
              Template has newer design
            </Button>
          )}
        </div>
        <div className="spacer" />
        <span className="faint" style={{ fontSize: 11.5 }}>
          {instance.source.templateName}
        </span>
        <IssuesButton issues={store.issues} onClick={() => setIssuesOpen(true)} />
        <Button
          variant="primary"
          disabled={!ffmpegOk || exportStore.status === 'running'}
          onClick={() => void exportStore.openDialog(instance)}
          title={ffmpegOk ? 'Export MP4 (Ctrl+E)' : 'FFmpeg is unavailable'}
        >
          Export ▶
        </Button>
      </div>

      <div className="editor-layout left-wide">
        <div className="panel">
          <div className="panel-header">
            <span>Slots</span>
            <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>
              {instance.slots.length} items
            </span>
          </div>
          <div className="panel-scroll">
            <SlotList
              onImport={() => void importDialog()}
              onDropFiles={(files, slotIndex) => void dropFiles(files, slotIndex)}
            />
          </div>
        </div>

        <div
          className="panel"
          style={{ borderRight: 'none', display: 'flex', flexDirection: 'column' }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault()
              setDropOverStage(true)
            }
          }}
          onDragLeave={() => setDropOverStage(false)}
          onDrop={(e) => {
            if (!e.dataTransfer.files?.length) return
            e.preventDefault()
            setDropOverStage(false)
            void dropFiles(Array.from(e.dataTransfer.files))
          }}
        >
          {dropOverStage && (
            <div className="banner info" style={{ margin: 12 }}>
              Drop to add these clips to the empty slots.
            </div>
          )}
          <PreviewPanel resolved={resolved} />
        </div>

        <div className="panel right">
          <Tabs
            tabs={[
              { id: 'slot', label: `Slot ${selectedIndex + 1}` },
              { id: 'video', label: 'Video' }
            ]}
            active={tab}
            onChange={(t) => setTab(t as 'slot' | 'video')}
          />
          <div className="panel-scroll">
            {tab === 'slot' ? (
              <SlotProperties onImport={() => void importDialog(selectedIndex)} />
            ) : (
              <VideoSettings resolved={resolved} />
            )}
          </div>
        </div>
      </div>

      {issuesOpen && (
        <IssuesPanel
          issues={store.issues}
          onClose={() => setIssuesOpen(false)}
          title="Video issues"
          onSelectSlot={(index) => {
            const slot = instance.slots[index]
            if (slot) useVideoStore.getState().selectSlot(slot.id)
            setIssuesOpen(false)
          }}
        />
      )}

      {updateDesignOpen && (
        <Modal
          title="Update design from template"
          onClose={() => setUpdateDesignOpen(false)}
          footer={
            <>
              <Button onClick={() => setUpdateDesignOpen(false)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={async () => {
                  setUpdateDesignOpen(false)
                  await store.updateDesign()
                }}
              >
                Update design
              </Button>
            </>
          }
        >
          <div>
            This replaces the design and the template assets of this video with the current template.
            All content (clips, titles, rankings, overrides) is kept.
          </div>
          <div className="hint">This cannot be undone.</div>
          {!store.templateExists && (
            <div className="banner bad mt14" style={{ marginBottom: 0 }}>
              The source template no longer exists, so the design cannot be updated.
            </div>
          )}
        </Modal>
      )}

      {exportStore.open && <ExportDialog instance={instance} durationSec={resolved?.totalDuration ?? 0} />}
    </div>
  )
}
