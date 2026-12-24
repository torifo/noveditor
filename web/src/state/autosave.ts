/**
 * Trailing-edge debounce helper used for autosave.
 *
 * `schedule()` (re)starts the timer; the callback fires once the caller stops editing for
 * `delayMs` — or `maxWaitMs` after the first unsaved edit when they never stop, so a long unbroken
 * stretch of writing is still saved. `cancel()` drops a pending callback.
 */
export class Debouncer {
  private timer: ReturnType<typeof setTimeout> | null = null
  private firstAt = 0

  constructor(
    private readonly delayMs: number,
    private readonly maxWaitMs: number,
    private readonly fn: () => void,
  ) {}

  schedule(): void {
    if (this.timer === null) this.firstAt = Date.now()
    else clearTimeout(this.timer)
    const wait = Math.min(this.delayMs, this.firstAt + this.maxWaitMs - Date.now())
    this.timer = setTimeout(() => {
      this.timer = null
      this.fn()
    }, wait)
  }

  cancel(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }
}
