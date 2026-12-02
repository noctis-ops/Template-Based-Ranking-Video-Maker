import { useCallback, useEffect, useState } from 'react'
import type { TemplateSummary, VideoSummary } from '@shared/ipc'
import { api } from '../../lib/api'
import { formatDate } from '../../lib/format'
import { useAppStore, toastError } from '../../stores/appStore'
import { Button, Checkbox, Field, Modal, Pill, Select, TextInput } from '../../components/ui/primitives'
import { IssuesPanel } from '../../components/common/IssuesPanel'

export function HomeScreen(): React.JSX.Element {
  const [templates, setTemplates] = useState<TemplateSummary[]>([])
  const [videos, setVideos] = useState<VideoSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [issues, setIssues] = useState<TemplateSummary | null>(null)
  const navigate = useAppStore((s) => s.navigate)
  const info = useAppStore((s) => s.info)
  const recovery = useAppStore((s) => s.recovery)
  const toast = useAppStore((s) => s.toast)
  const refreshInfo = useAppStore((s) => s.refreshInfo)
  const ffmpegOk = info?.ffmpeg.ok ?? false

  const refresh = useCallback(async () => {
    const [t, v] = await Promise.all([api.templates.list(), api.videos.list()])
    if (t.ok) setTemplates(t.data ?? [])
    if (v.ok) setVideos(v.data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const openTemplate = (id: string): void => navigate({ name: 'template', id })

  const useTemplate = async (id: string): Promise<void> => {
    try {
      const res = await api.videos.createFromTemplate(id)
      if (!res.ok || !res.data) {
        toast({ kind: 'error', message: res.error?.message ?? 'Could not create a video from this template.' })
        return
      }
      await refresh()
      navigate({ name: 'video', id: res.data.instance.id })
    } catch (err) {
      toastError(err)
    }
  }

  const duplicateTemplate = async (id: string): Promise<void> => {
    const res = await api.templates.duplicate(id)
    if (res.ok) {
      await refresh()
      toast({ kind: 'success', message: 'Template duplicated.' })
    } else toast({ kind: 'error', message: 'Duplicate failed.' })
  }

  const deleteTemplate = async (t: TemplateSummary): Promise<void> => {
    if (!window.confirm(`Move template "${t.name}" to the Recycle Bin?\n\nVideos created from it keep working.`)) return
    const res = await api.templates.remove(t.id)
    if (res.ok) {
      await refresh()
      toast({ kind: 'info', message: 'Template moved to the Recycle Bin.' })
    } else toast({ kind: 'error', message: 'Could not delete the template.' })
  }

  const duplicateVideo = async (id: string): Promise<void> => {
    const res = await api.videos.duplicate(id)
    if (res.ok) {
      await refresh()
      toast({ kind: 'success', message: 'Video duplicated.' })
    } else toast({ kind: 'error', message: 'Duplicate failed.' })
  }

  const deleteVideo = async (v: VideoSummary): Promise<void> => {
    if (!window.confirm(`Move video "${v.name}" to the Recycle Bin?`)) return
    const res = await api.videos.remove(v.id)
    if (res.ok) {
      await refresh()
      toast({ kind: 'info', message: 'Video moved to the Recycle Bin.' })
    } else toast({ kind: 'error', message: 'Could not delete the video.' })
  }

  const resumeLabel = recovery.resume
    ? recovery.resume.kind === 'video'
      ? videos.find((v) => v.id === recovery.resume?.id)?.name
      : templates.find((t) => t.id === recovery.resume?.id)?.name
    : null

  return (
    <div className="home">
      <div className="row" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 18 }}>Ranking Video Maker</h1>
          <div className="faint" style={{ fontSize: 12 }}>
            Template → Video → Preview → MP4
            {info ? ` · v${info.version}` : ''}
          </div>
        </div>
        <div className="spacer" style={{ flex: 1 }} />
        <Pill kind={ffmpegOk ? 'good' : 'bad'}>
          {ffmpegOk ? `FFmpeg ready${info?.ffmpeg.version ? ` · ${ffmpegVersion(info.ffmpeg.version)}` : ''}` : 'FFmpeg missing'}
        </Pill>
      </div>

      {!ffmpegOk && (
        <div className="banner bad">
          <div className="grow">
            <strong>FFmpeg is missing or broken.</strong>
            <div style={{ fontSize: 12, marginTop: 3 }}>
              Import and Export are disabled. Reinstall the app, or locate the executable manually.
            </div>
          </div>
          <Button
            onClick={async () => {
              await api.app.locateFfmpeg()
              await refreshInfo()
            }}
          >
            Locate ffmpeg.exe…
          </Button>
        </div>
      )}

      {recovery.resume && resumeLabel && (
        <div className="banner info">
          <div className="grow">
            Last session ended unexpectedly — Resume <strong>{resumeLabel}</strong>?
          </div>
          <Button
            variant="primary"
            onClick={() => {
              const r = recovery.resume
              if (!r) return
              useAppStore.getState().setRecovery({ resume: null })
              navigate(r.kind === 'video' ? { name: 'video', id: r.id } : { name: 'template', id: r.id })
            }}
          >
            Resume
          </Button>
          <Button variant="ghost" onClick={() => useAppStore.getState().setRecovery({ resume: null })}>
            Dismiss
          </Button>
        </div>
      )}

      {recovery.interruptedRenders.length > 0 && (
        <div className="banner warn">
          <div className="grow">Previous export was interrupted and its partial files were cleaned up.</div>
          <Button variant="ghost" onClick={() => useAppStore.getState().setRecovery({ interruptedRenders: [] })}>
            Dismiss
          </Button>
        </div>
      )}

      <h2>
        Templates <Pill>{templates.length}</Pill>
      </h2>
      <div className="card-grid">
        <div className="new-card" onClick={() => (ffmpegOk ? setShowNew(true) : openTemplate(''))} role="button">
          <div style={{ fontSize: 30, lineHeight: 1 }}>+</div>
          <div>New Template</div>
        </div>
        {templates.map((t) => (
          <div key={t.id} className={`template-card ${t.invalid ? 'invalid' : ''}`}>
            <div className="thumb">
              {t.thumbUrl ? <img src={t.thumbUrl} alt="" /> : <span className="faint">No preview</span>}
              {t.invalid && (
                <span style={{ position: 'absolute', top: 6, right: 6 }}>
                  <Pill kind="bad">Invalid</Pill>
                </span>
              )}
              {t.hasDraft && (
                <span style={{ position: 'absolute', top: 6, left: 6 }}>
                  <Pill kind="warn">Unsaved draft</Pill>
                </span>
              )}
            </div>
            <div className="body">
              <div className="name" title={t.name}>
                {t.name}
              </div>
              <div className="sub">{formatDate(t.updatedAt)}</div>
            </div>
            {t.invalid ? (
              <div className="actions">
                <Button size="sm" onClick={() => setIssues(t)}>
                  Details
                </Button>
                <Button
                  size="sm"
                  onClick={async () => {
                    const res = await api.templates.restoreBackup(t.id)
                    if (res.ok) {
                      await refresh()
                      toast({ kind: 'success', message: 'Backup restored.' })
                    } else toast({ kind: 'error', message: res.error?.message ?? 'Restore failed.' })
                  }}
                >
                  Restore backup
                </Button>
                <Button size="sm" variant="danger" onClick={() => void deleteTemplate(t)}>
                  Delete
                </Button>
              </div>
            ) : (
              <div className="actions">
                <Button size="sm" variant="primary" onClick={() => void useTemplate(t.id)} disabled={!ffmpegOk}>
                  Use Template
                </Button>
                <Button size="sm" onClick={() => openTemplate(t.id)}>
                  Edit
                </Button>
                <Button size="sm" variant="ghost" title="More" onClick={() => void duplicateTemplate(t.id)}>
                  Duplicate
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void deleteTemplate(t)} title="Delete template">
                  🗑
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      <h2 style={{ marginTop: 26 }}>
        Videos <Pill>{videos.length}</Pill>
      </h2>
      {videos.length === 0 ? (
        <div className="empty">No videos yet — pick a template and press “Use Template”.</div>
      ) : (
        <div className="video-list">
          {videos.map((v) => (
            <div key={v.id} className="video-row">
              <div className="mini-thumb">{v.thumbUrl ? <img src={v.thumbUrl} alt="" /> : null}</div>
              <div className="grow">
                <div style={{ fontFamily: 'var(--font-ui-bold)' }}>{v.name}</div>
                <div className="faint" style={{ fontSize: 11.5 }}>
                  {v.templateName || 'Template'} · {v.slotCount} slots · {formatDate(v.updatedAt)}
                </div>
              </div>
              {v.designOutdated && <Pill kind="accent">Template updated</Pill>}
              <Button size="sm" variant="primary" onClick={() => navigate({ name: 'video', id: v.id })}>
                Open
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void duplicateVideo(v.id)}>
                Duplicate
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void deleteVideo(v)}>
                🗑
              </Button>
            </div>
          ))}
        </div>
      )}

      {loading && <div className="faint mt14">Loading…</div>}

      {showNew && (
        <NewTemplateModal
          onClose={() => setShowNew(false)}
          onCreate={async (name, width, height) => {
            const res = await api.templates.create({ name, width, height })
            if (!res.ok || !res.data) {
              toast({ kind: 'error', message: res.error?.message ?? 'Could not create the template.' })
              return
            }
            setShowNew(false)
            await refresh()
            navigate({ name: 'template', id: res.data.template.id })
          }}
        />
      )}

      {issues && <IssuesPanel issues={issues.issues} onClose={() => setIssues(null)} title={`${issues.name} — issues`} />}
    </div>
  )
}

function ffmpegVersion(line: string): string {
  const m = /ffmpeg version (\S+)/.exec(line)
  return m ? m[1] : line.slice(0, 24)
}

function NewTemplateModal(props: {
  onClose: () => void
  onCreate: (name: string, width: number, height: number) => void
}): React.JSX.Element {
  const [name, setName] = useState('New template')
  const [preset, setPreset] = useState('1080x1920')
  const [blank, setBlank] = useState(false)
  const [width, height] = preset.split('x').map(Number)
  return (
    <Modal
      title="New Template"
      onClose={props.onClose}
      footer={
        <>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => props.onCreate(name.trim() || 'New template', blank ? 1080 : width, blank ? 1920 : height)}
          >
            Create
          </Button>
        </>
      }
    >
      <Field label="Name">
        <TextInput value={name} onChange={setName} selectOnFocus />
      </Field>
      <Field label="Canvas preset" hint="9:16 vertical video. The canvas can be changed later in the editor.">
        <Select
          value={preset}
          onChange={setPreset}
          options={[
            { value: '1080x1920', label: '1080 × 1920 (default)' },
            { value: '720x1280', label: '720 × 1280' }
          ]}
        />
      </Field>
      <Checkbox checked={blank} onChange={setBlank} label="Start from the default layout" />
    </Modal>
  )
}
