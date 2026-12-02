type KeymapHandler = () => void

interface Binding {
  key: string
  shift?: boolean
  ctrl?: boolean
  handler: KeymapHandler
  /** also fire while an input/textarea has focus (default false) */
  whileTyping?: boolean
}

let bound = false
const bindings: Binding[] = []

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable === true
}

function ensureListener(): void {
  if (bound) return
  bound = true
  window.addEventListener('keydown', (event) => {
    const typing = isTypingTarget(event.target)
    // iterate newest-first so a screen registered later wins over a global binding
    for (let i = bindings.length - 1; i >= 0; i--) {
      const binding = bindings[i]
      const expectedKey = binding.key.toLowerCase()
      const matches =
        event.key.toLowerCase() === expectedKey || event.code.toLowerCase() === expectedKey
      if (!matches) continue
      if (Boolean(binding.ctrl) !== (event.ctrlKey || event.metaKey)) continue
      if (Boolean(binding.shift) !== event.shiftKey) continue
      if (typing && !binding.whileTyping) continue
      event.preventDefault()
      binding.handler()
      return
    }
  })
}

/**
 * Register a screen-scoped shortcut. Returns an unbind function so leaving the
 * screen never leaves stale handlers behind.
 */
export function bindShortcut(binding: Binding): () => void {
  ensureListener()
  bindings.push(binding)
  return () => {
    const index = bindings.indexOf(binding)
    if (index >= 0) bindings.splice(index, 1)
  }
}

export function clearShortcuts(): void {
  bindings.length = 0
}
