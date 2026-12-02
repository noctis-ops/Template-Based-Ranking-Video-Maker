import { create } from 'zustand'
import type { ElementKey, Issue, Template, Rect, TextElement } from '@shared/schema'
import { validateTemplate } from '@shared/validate'
import { api } from '../lib/api'
import { History } from '../lib/history'
import { debounce } from '../lib/debounce'
import { useAppStore, toastError } from './appStore'

export type TemplateSection =
  | 'canvas'
  | 'background'
  | 'videoBox'
  | 'mainTitle'
  | 'rankNumber'
  | 'itemTitle'
  | 'itemSubtitle'
  | 'decorations'
  | 'slots'
  | 'transition'
  | 'audio'
  | 'render'

export type SampleMode = 'english' | 'arabic' | 'mixed'

interface TemplateState {
  template: Template | null
  original: Template | null
  thumbUrl: string | null
  issues: Issue[]
  selectedSection: TemplateSection
  selectedElement: ElementKey | null
  dirty: boolean
  draftState: 'idle' | 'saved' | 'saving' | 'unsaved'
  saveError: string | null
  sampleMode: SampleMode
  history: { canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }
  draftPrompt: Template | null
  fonts: string[]

  open(id: string): Promise<void>
  close(): void
  select(section: TemplateSection): void
  update(patch: Partial<Template>, label: string, mergeKey?: string): void
  updateElement(key: ElementKey, patch: Partial<TextElement>, label: string, mergeKey?: string): void
  updateStyle(key: ElementKey, patch: Partial<TextElement['style']>, label: string, mergeKey?: string): void
  setRect(key: ElementKey, rect: Rect, label: string, mergeKey?: string): void
  undo(): void
  redo(): void
  save(): Promise<boolean>
  saveAsNew(name: string): Promise<void>
  setSampleMode(mode: SampleMode): void
  acceptDraft(): void
  discardDraft(): void
  revalidate(): void
}

const draftSaver = debounce((template: Template) => {
  void api.templates
    .saveDraft(template)
    .then(() => useTemplateStore.setState({ draftState: 'saved' }))
    .catch(() => useTemplateStore.setState({ draftState: 'unsaved' }))
}, 700)

let history: History<Template> | null = null

function stripForHistory(t: Template): Template {
  return JSON.parse(JSON.stringify(t)) as Template
}

function refreshHistoryMeta(): void {
  const snap = history?.snapshot()
  useTemplateStore.setState({
    history: {
      canUndo: snap?.canUndo ?? false,
      canRedo: snap?.canRedo ?? false,
      undoLabel: snap?.undoLabel ?? null,
      redoLabel: snap?.redoLabel ?? null
    }
  })
}

export const useTemplateStore = create<TemplateState>((set, get) => ({
  template: null,
  original: null,
  thumbUrl: null,
  issues: [],
  selectedSection: 'canvas',
  selectedElement: null,
  dirty: false,
  draftState: 'idle',
  saveError: null,
  sampleMode: 'english',
  history: { canUndo: false, canRedo: false, undoLabel: null, redoLabel: null },
  draftPrompt: null,
  fonts: [],

  open: async (id) => {
    const res = await api.templates.open(id)
    if (!res.ok || !res.data) {
      throw new Error(res.error?.message ?? 'The template could not be opened.')
    }
    const { template, issues, draft, thumbUrl } = res.data
    history = new History(stripForHistory(template))
    const newerDraft = draft && draft.updatedAt > template.updatedAt ? draft : null
    set({
      template,
      original: template,
      thumbUrl: thumbUrl ? `${thumbUrl}` : null,
      issues,
      dirty: false,
      draftState: newerDraft ? 'unsaved' : 'idle',
      draftPrompt: newerDraft,
      selectedSection: 'canvas',
      selectedElement: null,
      saveError: null
    })
    refreshHistoryMeta()
  },

  close: () => {
    draftSaver.cancel()
    history = null
    set({ template: null, original: null, dirty: false, draftPrompt: null })
  },

  select: (section) => {
    const element = (['mainTitle', 'rankNumber', 'itemTitle', 'itemSubtitle'] as string[]).includes(section)
      ? (section as ElementKey)
      : null
    set({ selectedSection: section, selectedElement: element })
  },

  update: (patch, label, mergeKey) => {
    const current = get().template
    if (!current) return
    const next: Template = { ...current, ...patch }
    history?.push(stripForHistory(next), label, mergeKey)
    set({ template: next, dirty: true, draftState: 'saving' })
    refreshHistoryMeta()
    get().revalidate()
    draftSaver(next)
  },

  updateElement: (key, patch, label, mergeKey) => {
    const current = get().template
    if (!current) return
    const next: Template = {
      ...current,
      elements: { ...current.elements, [key]: { ...current.elements[key], ...patch } }
    }
    history?.push(stripForHistory(next), label, mergeKey)
    set({ template: next, dirty: true, draftState: 'saving' })
    refreshHistoryMeta()
    get().revalidate()
    draftSaver(next)
  },

  updateStyle: (key, patch, label, mergeKey) => {
    const current = get().template
    if (!current) return
    const next: Template = {
      ...current,
      elements: {
        ...current.elements,
        [key]: { ...current.elements[key], style: { ...current.elements[key].style, ...patch } }
      }
    }
    history?.push(stripForHistory(next), label, mergeKey)
    set({ template: next, dirty: true, draftState: 'saving' })
    refreshHistoryMeta()
    get().revalidate()
    draftSaver(next)
  },

  setRect: (key, rect, label, mergeKey) => {
    get().updateElement(key, { rect }, label, mergeKey)
  },

  undo: () => {
    const next = history?.undo()
    if (!next) return
    set({ template: next, dirty: true, draftState: 'saving' })
    refreshHistoryMeta()
    get().revalidate()
    draftSaver(next)
  },

  redo: () => {
    const next = history?.redo()
    if (!next) return
    set({ template: next, dirty: true, draftState: 'saving' })
    refreshHistoryMeta()
    get().revalidate()
    draftSaver(next)
  },

  save: async () => {
    const template = get().template
    if (!template) return false
    draftSaver.cancel()
    const res = await api.templates.save(template)
    if (!res.ok || !res.data) {
      set({ saveError: res.error?.message ?? 'Save failed.' })
      toastError(new Error(res.error?.message ?? 'Save failed.'))
      return false
    }
    if (res.data.issues.some((i) => i.severity === 'error')) {
      set({ issues: res.data.issues, saveError: 'Fix the errors before saving.' })
      useAppStore.getState().toast({
        kind: 'error',
        message: 'The template has errors and was not saved.',
        detail: res.data.issues.filter((i) => i.severity === 'error').slice(0, 3).map((i) => i.message).join('\n')
      })
      return false
    }
    history = new History(stripForHistory(res.data.template))
    set({
      template: res.data.template,
      original: res.data.template,
      issues: res.data.issues,
      dirty: false,
      draftState: 'idle',
      saveError: null,
      thumbUrl: res.data.thumbUrl ? `${res.data.thumbUrl}` : get().thumbUrl
    })
    refreshHistoryMeta()
    useAppStore.getState().toast({ kind: 'success', message: 'Template saved.' })
    return true
  },

  saveAsNew: async (name) => {
    const template = get().template
    if (!template) return
    await get().save()
    const dup = await api.templates.duplicate(template.id)
    if (dup.ok && dup.data) {
      await api.templates.rename(dup.data.id, name)
      useAppStore.getState().toast({ kind: 'success', message: 'Saved as a new template.' })
      await get().open(dup.data.id)
      useAppStore.getState().navigate({ name: 'template', id: dup.data.id })
    }
  },

  setSampleMode: (mode) => set({ sampleMode: mode }),

  acceptDraft: () => {
    const draft = get().draftPrompt
    if (!draft) return
    history = new History(stripForHistory(draft))
    set({ template: draft, draftPrompt: null, dirty: true, draftState: 'saved' })
    refreshHistoryMeta()
    get().revalidate()
  },

  discardDraft: () => {
    const template = get().template
    set({ draftPrompt: null, draftState: 'idle' })
    if (template) void api.templates.discardDraft(template.id)
  },

  revalidate: () => {
    const template = get().template
    if (!template) return
    const issues = validateTemplate(template)
    set({ issues })
  }
}))

export function templateIssues(): Issue[] {
  return useTemplateStore.getState().issues
}
