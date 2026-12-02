import { useTemplateStore } from '../../stores/templateStore'
import { isElementKey, TextProperties } from './properties/TextProperties'
import {
  AudioProps,
  BackgroundProps,
  CanvasProps,
  DecorationsProps,
  RenderProps,
  SlotsProps,
  TransitionProps,
  VideoBoxProps
} from './properties/CanvasProps'

export function PropertiesPanel(): React.JSX.Element {
  const section = useTemplateStore((s) => s.selectedSection)
  return (
    <>
      <div className="panel-header">{sectionTitle(section)}</div>
      <div className="panel-scroll">
        {isElementKey(section) ? (
          <TextProperties elementKey={section} />
        ) : section === 'canvas' ? (
          <CanvasProps />
        ) : section === 'background' ? (
          <BackgroundProps />
        ) : section === 'videoBox' ? (
          <VideoBoxProps />
        ) : section === 'decorations' ? (
          <DecorationsProps />
        ) : section === 'slots' ? (
          <SlotsProps />
        ) : section === 'transition' ? (
          <TransitionProps />
        ) : section === 'audio' ? (
          <AudioProps />
        ) : (
          <RenderProps />
        )}
      </div>
    </>
  )
}

function sectionTitle(section: string): string {
  const map: Record<string, string> = {
    canvas: 'Canvas & FPS',
    background: 'Background',
    videoBox: 'Video Box',
    mainTitle: 'Main Title',
    rankNumber: 'Rank Number',
    itemTitle: 'Item Title',
    itemSubtitle: 'Subtitle',
    decorations: 'Decorations',
    slots: 'Slots & Ranking',
    transition: 'Transition',
    audio: 'Audio',
    render: 'Render'
  }
  return map[section] ?? 'Properties'
}
