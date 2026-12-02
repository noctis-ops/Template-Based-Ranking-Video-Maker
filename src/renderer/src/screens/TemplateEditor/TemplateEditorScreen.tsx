import { useEffect, useMemo, useState } from 'react'
import type { ElementKey } from '@shared/schema'
import { useTemplateStore } from '../../stores/templateStore'
import { useAppStore } from '../../stores/appStore'
import { api } from '../../lib/api'
import { Stage } from '../../components/stage/Stage'
import { OverlayStage } from '../../components/stage/OverlayStage'
import { useOverlaySpec } from '../../lib/useOverlaySpec'
import { Button, Modal, Pill } from '../../components/ui/primitives'
import { IssuesButton, IssuesPanel } from '../../components/common/IssuesPanel'
import { HistoryButtons, useHistoryShortcuts } from '../../components/common/HistoryButtons'
import { SectionList } from './SectionList'
import { PropertiesPanel } from './PropertiesPanel'
import { bindShortcut } from '../../lib/keyboard'

const SAMPLE_TEXT: Record<string, { mainTitle: string; itemTitle: string; itemSubtitle: string }> = {
  english: { mainTitle: 'TOP 10 CARS', itemTitle: 'Porsche 911 GT3', itemSubtitle: 'The everyday supercar' },
  arabic: { mainTitle: 'أفضل 10 ألعاب', itemTitle: 'المركز الأول', itemSubtitle: 'الْمَرْكَزُ الْأَوَّلُ' },
  mixed: { mainTitle: 'أفضل 10 Games', itemTitle: 'Top 10 سيارات 🚗', itemSubtitle: '١٠ أفضل' }
}

export function TemplateEditorScreen({ id }: { id: string }): React.JSX.Element {
  const store = useTemplateStore()
  const navigate = useAppStore((s) => s.navigate)
  const toast = useAppStore((s) => s.toast)
  const [issuesOpen, setIssuesOpen] = useState(false)
  const [leaveConfirm, setLeaveConfirm] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [dragRect, setDragRect] = useState<{ key: ElementKey; rect: { x: number; y: number; width: number; height: number } } | null>(null)

  useEffect(() => {
    let cancelled = false
    void store
      .open(id)
      .catch((err: Error) => {
        if (!cancelled) setLoadError(err.message)
      })
    return () => {
      cancelled = true
      useTemplateStore.getState().close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useHistoryShortcuts(store.undo, store.redo)

  useEffect(() => {
    const offSave = bindShortcut({
      key: 's',
      ctrl: true,
      handler: () => void useTemplateStore.getState().save()
    })
    return offSave
  }, [])

  const template = store.template
  const designForPreview = useMemo(() => {
    if (!template || !dragRect) return template
    return {
      ...template,
      elements: {
        ...template.elements,
        [dragRect.key]: { ...template.elements[dragRect.key], rect: dragRect.rect }
      }
    }
  }, [template, dragRect])

  const sample = SAMPLE_TEXT[store.sampleMode] ?? SAMPLE_TEXT.english
  const spec = useOverlaySpec(
    designForPreview ?? template ?? ({} as never),
    {
      mainTitle: sample.mainTitle,
      rankNumber: (template?.ranking.format ?? '#{n}').replace('{nn}', template?.ranking.direction === 'countdown' ? String(template?.slots.defaultCount ?? 10).padStart(2, '0') : '01').replace('{n}', template?.ranking.direction === 'countdown' ? String(template?.slots.defaultCount ?? 10) : '1'),
      itemTitle: sample.itemTitle,
      itemSubtitle: sample.itemSubtitle
    },
    [template, store.sampleMode, dragRect]
  )

  if (loadError) {
    return (
      <div className="screen">
        <div className="topbar">
          <Button onClick={() => navigate({ name: 'home' })}>◄ Home</Button>
          <div className="title">Template could not be opened</div>
        </div>
        <div className="center-fill" style={{ flexDirection: 'column', gap: 12, padding: 30, textAlign: 'center' }}>
          <div>{loadError}</div>
          <Button
            onClick={async () => {
              const res = await api.templates.restoreBackup(id)
              if (res.ok) {
                setLoadError(null)
                await useTemplateStore.getState().open(id)
              } else {
                toast({ kind: 'error', message: res.error?.message ?? 'Restore failed.' })
              }
            }}
          >
            Restore backup
          </Button>
        </div>
      </div>
    )
  }

  if (!template) {
    return (
      <div className="screen">
        <div className="center-fill">
          <span className="spinner" /> Loading template…
        </div>
      </div>
    )
  }

  const guardLeave = (): void => {
    if (store.dirty) setLeaveConfirm(true)
    else navigate({ name: 'home' })
  }

  const assetUrlResolver = (rel: string): string => {
    if (rel.startsWith('http') || rel.startsWith('rvm:')) return rel
    return `rvm://template/${encodeURIComponent(template.id)}/${rel
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`
  }

  return (
    <div className="screen">
      <div className="topbar">
        <Button onClick={guardLeave}>◄ Home</Button>
        <div className="title" title={template.name}>
          {template.name}
        </div>
        <HistoryButtons history={store.history} onUndo={store.undo} onRedo={store.redo} />
        <div className="meta">
          {store.draftState === 'saved' && <Pill kind="good">Draft saved</Pill>}
          {store.draftState === 'saving' && <Pill>Draft saving…</Pill>}
          {store.dirty && store.draftState === 'idle' && <Pill kind="warn">Unsaved</Pill>}
          {!store.dirty && store.draftState === 'idle' && <Pill kind="good">Saved</Pill>}
        </div>
        <div className="spacer" />
        <IssuesButton issues={store.issues} onClick={() => setIssuesOpen(true)} />
        <Button
          onClick={() => {
            const name = window.prompt('Save as new template name', `${template.name} (copy)`)
            if (name) void store.saveAsNew(name)
          }}
        >
          Save As
        </Button>
        <Button variant="primary" onClick={() => void store.save()}>
          Save
        </Button>
      </div>

      <div className="editor-layout">
        <div className="panel">
          <SectionList
            selected={store.selectedSection}
            onSelect={store.select}
            template={template}
          />
        </div>

        <div className="stage-area">
          <div className="row" style={{ padding: '10px 14px 0', gap: 8 }}>
            <span className="faint" style={{ fontSize: 12 }}>
              Sample content
            </span>
            {(['english', 'arabic', 'mixed'] as const).map((mode) => (
              <Button
                key={mode}
                size="sm"
                active={store.sampleMode === mode}
                onClick={() => store.setSampleMode(mode)}
              >
                {mode === 'english' ? 'English' : mode === 'arabic' ? 'Arabic' : 'Mixed'}
              </Button>
            ))}
            <div className="spacer" style={{ flex: 1 }} />
            <span className="faint" style={{ fontSize: 11.5 }}>
              Drag an element to move it · size via the right panel
            </span>
          </div>
          <Stage
            design={designForPreview ?? template}
            interactive
            selected={store.selectedElement ?? (store.selectedSection === 'videoBox' ? 'videoBox' : null)}
            onSelect={(target) => {
              if (target === 'videoBox') store.select('videoBox')
              else if (target !== 'background') store.select(target)
            }}
            onRectPreview={(key, rect) => setDragRect({ key, rect })}
            onRectCommit={(key, rect) => {
              setDragRect(null)
              store.setRect(key, rect, 'Move element')
            }}
          >
            <div className="video-layer">
              <div
                style={{
                  position: 'absolute',
                  left: `calc(50% - ${template.canvas.width / 4}px)`,
                  top: 0,
                  width: template.canvas.width / 2,
                  height: '100%'
                }}
              />
            </div>
            {spec && <OverlayStage spec={spec} resolveAsset={assetUrlResolver} />}
          </Stage>
        </div>

        <div className="panel right">
          <PropertiesPanel />
        </div>
      </div>

      {issuesOpen && (
        <IssuesPanel
          issues={store.issues}
          onClose={() => setIssuesOpen(false)}
          title="Template issues"
        />
      )}

      {store.draftPrompt && (
        <Modal
          title="Unsaved draft found"
          onClose={() => store.discardDraft()}
          footer={
            <>
              <Button onClick={() => store.discardDraft()}>Discard draft</Button>
              <Button variant="primary" onClick={() => store.acceptDraft()}>
                Restore draft
              </Button>
            </>
          }
        >
          <div>
            A newer autosaved draft exists for this template ({store.draftPrompt.updatedAt.slice(0, 16).replace('T', ' ')}).
            Restore it, or discard it and continue with the last saved version?
          </div>
        </Modal>
      )}

      {leaveConfirm && (
        <Modal
          title="Unsaved changes"
          onClose={() => setLeaveConfirm(false)}
          footer={
            <>
              <Button onClick={() => setLeaveConfirm(false)}>Cancel</Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setLeaveConfirm(false)
                  navigate({ name: 'home' })
                }}
              >
                Discard
              </Button>
              <Button
                variant="primary"
                onClick={async () => {
                  const saved = await store.save()
                  if (saved) navigate({ name: 'home' })
                }}
              >
                Save
              </Button>
            </>
          }
        >
          <div>You have unsaved changes. Save them before leaving?</div>
          <div className="hint">
            If you leave without saving, the autosaved draft is kept and offered the next time you open this template.
          </div>
        </Modal>
      )}

    </div>
  )
}
