import type { Template } from '@shared/schema'
import type { TemplateSection } from '../../stores/templateStore'

const SECTIONS: { id: TemplateSection; label: string; icon: string }[] = [
  { id: 'canvas', label: 'Canvas & FPS', icon: '▭' },
  { id: 'background', label: 'Background', icon: '◧' },
  { id: 'videoBox', label: 'Video Box', icon: '▶' },
  { id: 'mainTitle', label: 'Main Title', icon: 'T' },
  { id: 'rankNumber', label: 'Rank Number', icon: '#' },
  { id: 'itemTitle', label: 'Item Title', icon: 't' },
  { id: 'itemSubtitle', label: 'Subtitle', icon: 's' },
  { id: 'decorations', label: 'Decorations', icon: '✦' },
  { id: 'slots', label: 'Slots & Ranking', icon: '≡' },
  { id: 'transition', label: 'Transition', icon: '⇄' },
  { id: 'audio', label: 'Audio', icon: '♪' },
  { id: 'render', label: 'Render', icon: '⚙' }
]

export function SectionList(props: {
  selected: TemplateSection
  onSelect: (section: TemplateSection) => void
  template: Template
}): React.JSX.Element {
  return (
    <div className="section-list">
      {SECTIONS.map((section) => {
        const element = ['mainTitle', 'rankNumber', 'itemTitle', 'itemSubtitle'].includes(section.id)
          ? props.template.elements[section.id as 'mainTitle']
          : null
        return (
          <div
            key={section.id}
            className={`section-item ${props.selected === section.id ? 'active' : ''}`}
            onClick={() => props.onSelect(section.id)}
            role="button"
          >
            <span className="faint" style={{ width: 16, textAlign: 'center' }}>
              {section.icon}
            </span>
            <span style={{ flex: 1 }}>{section.label}</span>
            {element && !element.enabled ? <span className="faint" style={{ fontSize: 10 }}>off</span> : null}
          </div>
        )
      })}
    </div>
  )
}
