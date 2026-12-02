export interface HistoryEntry<T> {
  state: T
  label: string
  /** merged key: entries with the same key inside the timeout become one step */
  mergeKey?: string
  at: number
}

export interface HistoryOptions {
  limit?: number
  mergeWindowMs?: number
}

/**
 * §22.2 — snapshot history with gesture merging.
 * Zustand stores hand in their *data* state (never UI-only state) and the
 * controller decides whether a change is a new step or part of the current one.
 */
export class History<T> {
  private past: HistoryEntry<T>[] = []
  private future: HistoryEntry<T>[] = []
  private present: HistoryEntry<T>

  constructor(
    initial: T,
    private readonly opts: HistoryOptions = {}
  ) {
    this.present = { state: initial, label: 'initial', at: Date.now() }
  }

  get state(): T {
    return this.present.state
  }

  get canUndo(): boolean {
    return this.past.length > 0
  }
  get canRedo(): boolean {
    return this.future.length > 0
  }
  get undoLabel(): string | null {
    return this.past.at(-1)?.label ?? null
  }
  get redoLabel(): string | null {
    return this.future.at(-1)?.label ?? null
  }

  /**
   * Record a new state. `mergeKey` groups fast successive edits of the same field
   * (typing, dragging a slider) into a single undo step.
   */
  push(next: T, label: string, mergeKey?: string): void {
    const limit = this.opts.limit ?? 120
    const mergeWindow = this.opts.mergeWindowMs ?? 900
    const now = Date.now()
    const sameGesture =
      mergeKey !== undefined &&
      this.present.mergeKey === mergeKey &&
      now - this.present.at < mergeWindow
    if (sameGesture) {
      this.present = { state: next, label, mergeKey, at: now }
      this.future = []
      return
    }
    this.past.push(this.present)
    if (this.past.length > limit) this.past.shift()
    this.present = { state: next, label, mergeKey, at: now }
    this.future = []
  }

  undo(): T | null {
    const prev = this.past.pop()
    if (!prev) return null
    this.future.push(this.present)
    this.present = prev
    return this.present.state
  }

  redo(): T | null {
    const next = this.future.pop()
    if (!next) return null
    this.past.push(this.present)
    this.present = next
    return this.present.state
  }

  reset(state: T): void {
    this.past = []
    this.future = []
    this.present = { state, label: 'initial', at: Date.now() }
  }

  /** replace the present without creating a history step (e.g. autosave echo) */
  replace(next: T): void {
    this.present = { ...this.present, state: next }
  }

  snapshot(): { canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null; depth: number } {
    return {
      canUndo: this.canUndo,
      canRedo: this.canRedo,
      undoLabel: this.undoLabel,
      redoLabel: this.redoLabel,
      depth: this.past.length
    }
  }
}
