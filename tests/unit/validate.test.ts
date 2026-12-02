import { describe, it, expect } from 'vitest'
import { validateTemplate, validateInstance, isSafeRelativeAssetPath, summarizeIssues } from '@shared/validate'
import { createDefaultTemplate } from '@shared/defaults'
import type { Template, VideoInstance } from '@shared/schema'

const template = (): Template => createDefaultTemplate({ id: 'tpl_validation', name: 'Validation test', width: 1080, height: 1920 })

const codes = (issues: { code: string }[]): string[] => issues.map((i) => i.code)

describe('template validation (§13)', () => {
  it('the default template is valid', () => {
    const issues = validateTemplate(template())
    expect(issues.filter((i) => i.severity === 'error')).toEqual([])
  })

  it('rejects an unknown schema version and a broken canvas', () => {
    const t = template() as unknown as Record<string, unknown>
    t.schemaVersion = 99
    const issues = validateTemplate(t)
    expect(codes(issues)).toContain('T_SCHEMA')
    const bad = template() as unknown as Record<string, unknown>
    ;(bad.canvas as Record<string, unknown>).width = 0
    expect(codes(validateTemplate(bad))).toContain('T_CANVAS')
  })

  it('rejects a rank format without a placeholder', () => {
    const t = template()
    t.ranking.format = 'No number here'
    expect(codes(validateTemplate(t))).toContain('T_RANKING')
  })

  it('rejects unsafe asset paths and missing files', () => {
    const t = template()
    t.background.image = '../../etc/passwd'
    expect(codes(validateTemplate(t))).toContain('T_ASSET_PATH')
    const t2 = template()
    t2.background.image = 'assets/bg.png'
    const withChecker = validateTemplate(t2, { assetExists: () => false })
    expect(codes(withChecker)).toContain('T_ASSET_MISSING')
    const ok = validateTemplate(t2, { assetExists: () => true })
    expect(ok.filter((i) => i.severity === 'error')).toEqual([])
  })

  it('rejects an element fully outside the canvas and warns when it only overflows', () => {
    const t = template()
    t.elements.mainTitle.rect.x = 2000
    expect(validateTemplate(t).some((i) => i.code === 'T_TEXT' && i.severity === 'error')).toBe(true)

    const warn = template()
    const rect = warn.elements.itemTitle.rect
    rect.y = warn.canvas.height - 40
    const warnIssues = validateTemplate(warn)
    expect(warnIssues.some((i) => i.code === 'T_RECT_OUTSIDE' && i.severity === 'warning')).toBe(true)
    expect(warnIssues.filter((i) => i.severity === 'error' && i.code !== 'T_TRANSITION')).toEqual([])
  })

  it('slot counts must be ordered and the default inside the range', () => {
    const t = template()
    t.slots.minCount = 5
    t.slots.maxCount = 3
    expect(codes(validateTemplate(t))).toContain('T_SLOTS')
  })

  it('rejects a fade longer than 1s / 40% of the default slot duration', () => {
    const t = template()
    t.transition = { type: 'fade', duration: 4 }
    expect(codes(validateTemplate(t))).toContain('T_TRANSITION')
    const t2 = template()
    t2.transition = { type: 'fade', duration: 0.9 }
    t2.slots.defaultDuration = 1
    expect(codes(validateTemplate(t2))).toContain('T_TRANSITION')
  })

  it('fps and bitrate limits are enforced', () => {
    const t = template()
    t.canvas.fps = 240 as never
    expect(codes(validateTemplate(t))).toContain('T_CANVAS')
    const t2 = template()
    t2.render.crf = 60
    expect(codes(validateTemplate(t2))).toContain('T_RENDER')
  })

  it('reports Arabic sample-text problems through the same path as English', () => {
    const t = template()
    t.elements.mainTitle.text = 'أفضل 10 ألعاب'
    t.ranking.format = '#{n}'
    expect(validateTemplate(t).filter((i) => i.severity === 'error')).toEqual([])
  })

  it('isSafeRelativeAssetPath blocks traversal and absolute paths', () => {
    expect(isSafeRelativeAssetPath('assets/bg.png')).toBe(true)
    expect(isSafeRelativeAssetPath('assets/صور/خلفية.png')).toBe(true)
    expect(isSafeRelativeAssetPath('../bg.png')).toBe(false)
    expect(isSafeRelativeAssetPath('/etc/passwd')).toBe(false)
    expect(isSafeRelativeAssetPath('C:/Windows/win.ini')).toBe(false)
    expect(isSafeRelativeAssetPath('assets\\bg.png')).toBe(false)
    expect(isSafeRelativeAssetPath('./assets/bg.png')).toBe(false)
    expect(isSafeRelativeAssetPath('')).toBe(false)
  })

  it('summarizeIssues counts severities', () => {
    const t = template()
    t.elements.mainTitle.rect.x = 2000
    t.elements.itemTitle.rect.y = t.canvas.height - 40
    const s = summarizeIssues(validateTemplate(t))
    expect(s.errors).toBeGreaterThanOrEqual(1)
    expect(s.warnings).toBeGreaterThanOrEqual(1)
  })
})

describe('instance validation (§13)', () => {
  const instance = (): VideoInstance => {
    const design = template()
    return {
      schemaVersion: 1,
      id: 'vid_validation',
      name: 'Instance test',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: { templateId: design.id, templateName: design.name, templateUpdatedAt: design.updatedAt },
      design,
      mainTitle: design.elements.mainTitle.text,
      overrides: { ranking: {}, transition: {}, music: { mode: 'template' }, originalAudio: {} },
      slots: Array.from({ length: design.slots.defaultCount }, (_, i) => ({
        id: `slot_${i}`,
        title: '',
        subtitle: '',
        rankLabel: null,
        media: null,
        trimStart: 0,
        duration: null,
        fit: null,
        crop: { x: 0.5, y: 0.5 },
        audio: { muted: null, volume: null },
        transitionIn: 'inherit' as const
      })),
      export: { fileName: null }
    }
  }

  it('empty slots are export-blocking errors (§11.3) and carry a slot index', () => {
    const issues = validateInstance(instance())
    const empties = issues.filter((i) => i.code === 'I_SLOT_EMPTY')
    expect(empties).toHaveLength(10)
    expect(empties.every((i) => i.severity === 'error')).toBe(true)
    expect(empties[0].slotIndex).toBe(0)
    // preview-only validation ignores empty slots
    expect(validateInstance(instance(), { forPreview: true }).filter((i) => i.code === 'I_SLOT_EMPTY')).toEqual([])
  })

  it('too many slots is an error', () => {
    const inst = instance()
    inst.slots = Array.from({ length: inst.design.slots.maxCount + 1 }, (_, i) => ({
      ...inst.slots[0],
      id: `slot_dup_${i % 2}`
    }))
    expect(codes(validateInstance(inst))).toContain('I_SLOT_COUNT')
    expect(codes(validateInstance(inst))).toContain('I_SLOT_DUP')
  })

  it('a slot referencing media that is not in the media map is reported', () => {
    const inst = instance()
    inst.slots[0].media = { path: 'C:/clips/a.mp4', kind: 'video', assetKey: 'missing' }
    const issues = validateInstance(inst, { media: {} as never })
    expect(issues.some((i) => i.code === 'I_MEDIA_MISSING' && i.slotIndex === 0)).toBe(true)
  })

  it('a moved/deleted source file is an error (export would fail)', () => {
    const inst = instance()
    inst.slots[0].media = { path: 'C:/clips/a.mp4', kind: 'video', assetKey: 'k1' }
    const issues = validateInstance(inst, {
      media: { k1: { durationSec: 5, status: 'missing', path: 'C:/clips/a.mp4' } } as never
    })
    expect(issues.some((i) => i.severity === 'error' && i.path === 'slots.0' && i.code === 'I_MEDIA_MISSING')).toBe(true)
  })

  it('Arabic titles with mixed digits are accepted and only empty slots block export', () => {
    const inst = instance()
    inst.mainTitle = 'أفضل 10 Games'
    inst.slots[0].title = 'المركز الأول'
    inst.slots[0].subtitle = '١٠ أفضل'
    inst.overrides.ranking.numerals = 'arabic-indic'
    const errors = validateInstance(inst).filter((i) => i.severity === 'error')
    expect(errors.every((i) => i.code === 'I_SLOT_EMPTY')).toBe(true)
    expect(validateInstance(inst).some((i) => i.path?.includes('mainTitle'))).toBe(false)
  })
})
