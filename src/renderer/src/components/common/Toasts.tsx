import { useAppStore } from '../../stores/appStore'

export function Toasts(): React.JSX.Element {
  const toasts = useAppStore((s) => s.toasts)
  const dismiss = useAppStore((s) => s.dismissToast)
  const setLogOpen = useAppStore((s) => s.setLogOpen)
  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <div className="grow">
            <div className="wrap">{t.message}</div>
            {t.detail ? <div className="detail">{t.detail}</div> : null}
            {t.loggable ? (
              <button
                type="button"
                className="btn sm ghost"
                style={{ marginTop: 6, paddingLeft: 0 }}
                onClick={() => setLogOpen(true)}
              >
                Show log
              </button>
            ) : null}
          </div>
          <button type="button" className="close" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      ))}
    </div>
  )
}
