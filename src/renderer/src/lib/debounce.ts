export interface Debounced<A extends unknown[]> {
  (...args: A): void
  flush(): void
  cancel(): void
  pending(): boolean
}

/** Trailing-edge debounce with flush/cancel (autosave + draft saving). */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, wait: number): Debounced<A> {
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastArgs: A | null = null

  const wrapped = ((...args: A) => {
    lastArgs = args
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      const args2 = lastArgs
      lastArgs = null
      if (args2) fn(...args2)
    }, wait)
  }) as Debounced<A>

  wrapped.flush = () => {
    if (timer) clearTimeout(timer)
    timer = null
    const args = lastArgs
    lastArgs = null
    if (args) fn(...args)
  }
  wrapped.cancel = () => {
    if (timer) clearTimeout(timer)
    timer = null
    lastArgs = null
  }
  wrapped.pending = () => timer !== null
  return wrapped
}
