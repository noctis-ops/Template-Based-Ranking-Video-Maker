import type { Issue } from '@shared/schema'
import { Modal, Pill } from '../ui/primitives'
import { summarizeIssues } from '@shared/validate'

export function IssuesButton(props: {
  issues: Issue[]
  onClick: () => void
  title?: string
}): React.JSX.Element {
  const { errors, warnings } = summarizeIssues(props.issues)
  const kind = errors > 0 ? 'bad' : warnings > 0 ? 'warn' : 'good'
  return (
    <button
      type="button"
      className={`btn ${errors > 0 ? 'danger' : ''}`}
      onClick={props.onClick}
      title={props.title ?? 'Validation issues'}
    >
      <span className={`pill ${kind}`} style={{ height: 18, padding: '0 6px' }}>
        {errors > 0 ? `${errors} error${errors > 1 ? 's' : ''}` : warnings > 0 ? `${warnings} warning${warnings > 1 ? 's' : ''}` : 'OK'}
      </span>
      <span>Issues</span>
    </button>
  )
}

export function IssuesPanel(props: {
  issues: Issue[]
  onClose: () => void
  onSelectSlot?: (index: number) => void
  title?: string
}): React.JSX.Element {
  const { errors, warnings } = summarizeIssues(props.issues)
  return (
    <Modal
      title={props.title ?? 'Issues'}
      onClose={props.onClose}
      footer={
        <>
          <span className="faint" style={{ marginRight: 'auto' }}>
            {errors} error(s) · {warnings} warning(s)
          </span>
          <button type="button" className="btn" onClick={props.onClose}>
            Close
          </button>
        </>
      }
    >
      {props.issues.length === 0 ? (
        <div className="empty">No issues — this design passes validation.</div>
      ) : (
        <div className="issues-list">
          {props.issues.map((issue, i) => (
            <div
              key={`${issue.code}-${issue.path}-${i}`}
              className={`issue ${issue.severity}`}
              onClick={() => {
                if (issue.slotIndex !== undefined) props.onSelectSlot?.(issue.slotIndex)
              }}
              style={{ cursor: issue.slotIndex !== undefined ? 'pointer' : 'default' }}
            >
              <Pill kind={issue.severity === 'error' ? 'bad' : 'warn'}>
                {issue.severity === 'error' ? 'Error' : 'Warning'}
              </Pill>
              <div className="grow" style={{ flex: 1 }}>
                <div className="wrap">{issue.message}</div>
                <div className="code">
                  {issue.code}
                  {issue.path ? ` · ${issue.path}` : ''}
                  {issue.slotIndex !== undefined ? ` · Slot #${issue.slotIndex + 1}` : ''}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}
