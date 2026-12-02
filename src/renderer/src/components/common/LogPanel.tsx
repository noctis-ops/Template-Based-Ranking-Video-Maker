import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { Modal } from '../ui/primitives'
import { useAppStore } from '../../stores/appStore'

/** §25 — "Show log" gives developers the detailed trace without blocking the user. */
export function LogPanel(): React.JSX.Element | null {
  const open = useAppStore((s) => s.logOpen)
  const setOpen = useAppStore((s) => s.setLogOpen)
  const [text, setText] = useState('')

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void api.app.readLog(300).then((res) => {
      if (!cancelled && res.ok) setText(res.data ?? '')
    })
    return () => {
      cancelled = true
    }
  }, [open])

  if (!open) return null
  return (
    <Modal
      title="Application log"
      wide
      onClose={() => setOpen(false)}
      footer={
        <>
          <button type="button" className="btn" onClick={() => void api.app.openLog()}>
            Open log file
          </button>
          <button type="button" className="btn primary" onClick={() => setOpen(false)}>
            Close
          </button>
        </>
      }
    >
      <div className="log-view">{text || 'The log is empty.'}</div>
    </Modal>
  )
}
