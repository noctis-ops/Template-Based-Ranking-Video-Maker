import { useEffect } from 'react'
import { useAppStore } from './stores/appStore'
import { HomeScreen } from './screens/Home/HomeScreen'
import { TemplateEditorScreen } from './screens/TemplateEditor/TemplateEditorScreen'
import { VideoEditorScreen } from './screens/VideoEditor/VideoEditorScreen'
import { Toasts } from './components/common/Toasts'
import { LogPanel } from './components/common/LogPanel'
import { api } from './lib/api'

export function App(): React.JSX.Element {
  const route = useAppStore((s) => s.route)
  const info = useAppStore((s) => s.info)
  const loading = useAppStore((s) => s.loading)
  const bootError = useAppStore((s) => s.bootError)
  const refreshInfo = useAppStore((s) => s.refreshInfo)
  const setRecovery = useAppStore((s) => s.setRecovery)

  useEffect(() => {
    void refreshInfo()
  }, [refreshInfo])

  useEffect(() => {
    if (!window.api?.app?.onRecovery) return
    const off = window.api.app.onRecovery((payload: unknown) => {
      const data = payload as { resume?: { kind: 'template' | 'video'; id: string }; interruptedRenders?: string[] }
      if (data.resume) setRecovery({ resume: data.resume })
      if (data.interruptedRenders) setRecovery({ interruptedRenders: data.interruptedRenders })
    })
    return off
  }, [setRecovery])

  useEffect(() => {
    const handler = (e: KeyboardEvent): void => {
      if (e.key === 'F12') void api.app.openLog()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  if (loading) {
    return (
      <div className="app-shell">
        <div className="center-fill">
          <span className="spinner" /> Starting Ranking Video Maker…
        </div>
      </div>
    )
  }

  if (bootError || !info) {
    return (
      <div className="app-shell">
        <div className="center-fill" style={{ flexDirection: 'column', gap: 12 }}>
          <div>Ranking Video Maker could not start.</div>
          <div className="faint">{bootError}</div>
        </div>
      </div>
    )
  }

  return (
    <div className="app-shell">
      {route.name === 'home' && <HomeScreen />}
      {route.name === 'template' && <TemplateEditorScreen id={route.id} />}
      {route.name === 'video' && <VideoEditorScreen id={route.id} />}
      <Toasts />
      <LogPanel />
    </div>
  )
}
