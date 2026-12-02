import { useEffect, useMemo, useState } from 'react'
import type { VideoInstance } from '@shared/schema'
import { summarizeIssues } from '@shared/validate'
import { useExportStore } from '../../stores/exportStore'
import { useAppStore } from '../../stores/appStore'
import { api } from '../../lib/api'
import { Button, Field, Modal, Pill, TextInput } from '../ui/primitives'
import { formatDuration, formatElapsed, percent } from '../../lib/format'

const STAGES = [
  { id: 'validating', label: 'Validating' },
  { id: 'preparing', label: 'Preparing' },
  { id: 'rendering', label: 'Rendering' },
  { id: 'finalizing', label: 'Finalizing' }
] as const

export function ExportDialog({ instance, durationSec }: { instance: VideoInstance; durationSec: number }): React.JSX.Element | null {
  const store = useExportStore()
  const toast = useAppStore((s) => s.toast)
  const [showAllIssues, setShowAllIssues] = useState(false)
  const [stalled, setStalled] = useState(false)

  useEffect(() => {
    if (store.status !== 'running') {
      setStalled(false)
      return
    }
    const id = setInterval(() => {
      setStalled(Date.now() - store.lastProgressAt > 60_000)
    }, 2000)
    return () => clearInterval(id)
  }, [store.status, store.lastProgressAt])

  const { errors, warnings } = useMemo(() => summarizeIssues(store.issues), [store.issues])

  if (!store.open) return null

  const close = (): void => {
    if (store.status === 'running') return
    if (store.status === 'success') {
      store.close()
      return
    }
    store.close()
  }

  const startExport = async (): Promise<void> => {
    await store.start(instance)
    if (useExportStore.getState().status === 'error') {
      const err = useExportStore.getState().error
      if (err?.message) toast({ kind: 'error', message: err.message })
    }
  }

  return (
    <Modal
      title="Export video"
      wide
      closable={store.status !== 'running'}
      onClose={close}
      footer={
        store.status === 'confirm' ? (
          <>
            <span className="faint" style={{ marginRight: 'auto', fontSize: 12 }}>
              {errors > 0
                ? `${errors} error(s) must be fixed before exporting.`
                : warnings > 0
                  ? `${warnings} warning(s) — you can export anyway.`
                  : 'Ready to export.'}
            </span>
            <Button onClick={close}>Cancel</Button>
            <Button variant="primary" onClick={() => void startExport()} disabled={errors > 0}>
              {warnings > 0 ? 'Export anyway' : 'Export'}
            </Button>
          </>
        ) : store.status === 'running' ? (
          <>
            <span className="faint" style={{ marginRight: 'auto', fontSize: 12 }}>
              Rendering on your CPU — the editor is read-only until this finishes.
            </span>
            <Button variant="danger" onClick={() => void store.cancel()}>
              Cancel export
            </Button>
          </>
        ) : store.status === 'success' ? (
          <>
            <Button
              onClick={async () => {
                if (store.outputPath) await api.app.showInFolder(store.outputPath)
              }}
            >
              Show in folder
            </Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (store.outputPath) await api.app.openPath(store.outputPath)
              }}
            >
              Open file
            </Button>
            <Button variant="ghost" onClick={close}>
              Close
            </Button>
          </>
        ) : (
          <>
            <Button onClick={() => store.reset()}>{store.status === 'cancelled' ? 'Try again' : 'Back'}</Button>
            <Button variant="primary" onClick={close}>
              Close
            </Button>
          </>
        )
      }
    >
      {(store.status === 'confirm' || store.status === 'idle') && (
        <>
          <Field label="File name">
            <TextInput value={store.fileName} onChange={(name) => void store.setFileName(name)} />
          </Field>
          <Field label="Output folder">
            <div className="row">
              <input className="input" value={store.outputDir} readOnly style={{ flex: 1 }} />
              <Button onClick={() => void store.browseOutputDir()}>Browse…</Button>
            </div>
          </Field>
          <div className="row" style={{ gap: 16, marginTop: 6 }}>
            <span className="faint">{(instance.slots.length)} items</span>
            <span className="faint">{formatDuration(durationSec)}</span>
            <span className="faint">
              {instance.design.canvas.width}×{instance.design.canvas.height} @ {instance.design.canvas.fps}fps
            </span>
          </div>

          {store.issues.length > 0 && (
            <div className="mt14">
              <div className="field-label">Validation</div>
              <div className="issues-list">
                {(showAllIssues ? store.issues : store.issues.slice(0, 5)).map((issue, i) => (
                  <div key={`${issue.code}-${i}`} className={`issue ${issue.severity}`}>
                    <Pill kind={issue.severity === 'error' ? 'bad' : 'warn'}>
                      {issue.severity === 'error' ? 'Error' : 'Warning'}
                    </Pill>
                    <div style={{ flex: 1 }}>
                      <div>{issue.message}</div>
                      <div className="code">
                        {issue.code} {issue.path ? `· ${issue.path}` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {store.issues.length > 5 && (
                <Button size="sm" variant="ghost" onClick={() => setShowAllIssues((v) => !v)}>
                  {showAllIssues ? 'Show less' : `Show all ${store.issues.length}`}
                </Button>
              )}
            </div>
          )}
        </>
      )}

      {store.status === 'running' && (
        <>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <strong>{store.message || 'Exporting…'}</strong>
            <span className="mono">{percent(store.progress)}</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${Math.round(store.progress * 100)}%` }} />
          </div>
          <div className="stage-steps">
            {STAGES.map((stage) => {
              const order = STAGES.findIndex((s) => s.id === stage.id)
              const currentOrder = STAGES.findIndex((s) => s.id === store.stage)
              return (
                <span
                  key={stage.id}
                  className={`stage-step ${store.stage === stage.id ? 'active' : order < currentOrder ? 'done' : ''}`}
                >
                  {stage.label}
                </span>
              )
            })}
            {store.itemCount > 0 && store.stage === 'rendering' && (
              <span className="stage-step active">
                item {store.item} / {store.itemCount}
              </span>
            )}
          </div>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="faint">Elapsed {formatElapsed(store.elapsedMs)}</span>
            <span className="faint">
              {store.etaSec !== null && store.progress > 0.1 ? `about ${formatElapsed(store.etaSec * 1000)} remaining` : ''}
            </span>
          </div>
          {stalled && (
            <div className="banner warn mt14" style={{ marginBottom: 0 }}>
              <div className="grow">Still working… the encoder has not reported progress for a while.</div>
            </div>
          )}
        </>
      )}

      {store.status === 'success' && (
        <>
          <div className="banner info" style={{ marginBottom: 12 }}>
            <div className="grow">
              <strong>Export finished</strong>
              <div className="mono wrap mt8">{store.outputPath}</div>
            </div>
          </div>
          <div className="row" style={{ gap: 16 }}>
            <span className="faint">{formatDuration(store.durationSec)}</span>
            <span className="faint">Elapsed {formatElapsed(store.elapsedMs)}</span>
          </div>
        </>
      )}

      {store.status === 'cancelled' && (
        <div className="banner warn">
          <div className="grow">Export cancelled. Temporary files were removed; nothing was written to the output folder.</div>
        </div>
      )}

      {store.status === 'error' && store.error && (
        <>
          <div className="banner bad" style={{ marginBottom: 12 }}>
            <div className="grow">
              <strong>{store.error.message}</strong>
              {store.error.code ? <div className="mono mt8">{store.error.code}</div> : null}
            </div>
          </div>
          <div className="row">
            <Button size="sm" onClick={() => void api.app.openLog()}>
              Show log
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void store.reset()}>
              Dismiss
            </Button>
          </div>
          {store.error.detail ? (
            <div className="log-view mt8">{store.error.detail}</div>
          ) : null}
        </>
      )}
    </Modal>
  )
}
