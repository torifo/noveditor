/**
 * Call `close` when the user asks to leave whatever is open: Esc, or the back gesture/button on
 * Android — where it would otherwise leave the app. `CloseWatcher` covers both and always closes
 * only the topmost thing; browsers without it fall back to the Esc key. Returns the cleanup.
 */
export function onCloseRequest(close: () => void): () => void {
  const Watcher = (window as unknown as { CloseWatcher?: new () => EventTarget & { destroy(): void } })
    .CloseWatcher
  if (Watcher) {
    const watcher = new Watcher()
    watcher.addEventListener('close', close)
    return () => watcher.destroy()
  }
  const onKeydown = (e: KeyboardEvent): void => {
    // Esc also cancels a Japanese conversion, and closes a <dialog> by itself.
    if (e.key === 'Escape' && !e.isComposing && !document.querySelector('dialog[open]')) close()
  }
  document.addEventListener('keydown', onKeydown)
  return () => document.removeEventListener('keydown', onKeydown)
}
