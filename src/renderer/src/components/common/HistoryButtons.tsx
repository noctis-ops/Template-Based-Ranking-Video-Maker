import { useEffect } from 'react'
import { IconButton } from '../ui/primitives'
import { bindShortcut } from '../../lib/keyboard'

export interface HistoryState {
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | null
  redoLabel: string | null
}

export function HistoryButtons(props: {
  history: HistoryState
  onUndo: () => void
  onRedo: () => void
}): React.JSX.Element {
  return (
    <div className="btn-group">
      <IconButton
        title={props.history.canUndo ? `Undo ${props.history.undoLabel ?? ''} (Ctrl+Z)` : 'Nothing to undo'}
        onClick={props.onUndo}
        disabled={!props.history.canUndo}
      >
        ↶
      </IconButton>
      <IconButton
        title={props.history.canRedo ? `Redo ${props.history.redoLabel ?? ''} (Ctrl+Shift+Z)` : 'Nothing to redo'}
        onClick={props.onRedo}
        disabled={!props.history.canRedo}
      >
        ↷
      </IconButton>
    </div>
  )
}

/**
 * §22.2 — Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y.
 * Inside a text field the native undo of that field keeps working (no double undo).
 */
export function useHistoryShortcuts(onUndo: () => void, onRedo: () => void): void {
  useEffect(() => {
    const offUndo = bindShortcut({ key: 'z', handler: onUndo })
    const offRedo = bindShortcut({ key: 'z', shift: true, handler: onRedo })
    const offRedoY = bindShortcut({ key: 'y', handler: onRedo })
    return () => {
      offUndo()
      offRedo()
      offRedoY()
    }
  }, [onUndo, onRedo])
}
