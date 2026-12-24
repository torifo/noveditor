<script lang="ts">
  import type { AppState } from '../state/appState.svelte'

  let { app }: { app: AppState } = $props()

  // Undo is the only way back from a delete, so leave time to notice and reach it.
  const UNDO_MS = 15000

  // Each delete mints a fresh toast object, so this effect re-runs and the timer resets; the
  // cleanup clears it on dismiss/replace/unmount.
  $effect(() => {
    const toast = app.toast
    if (toast === null) return
    const timer = setTimeout(() => app.dismissToast(), UNDO_MS)
    return () => clearTimeout(timer)
  })
</script>

{#if app.toast}
  <!-- role="status" announces without stealing focus. -->
  <div class="toast" role="status">
    <p>{app.toast.message}</p>
    <button class="act" onclick={() => app.undoDelete()}>元に戻す</button>
    <button class="icon-btn bare" aria-label="通知を閉じる" onclick={() => app.dismissToast()}>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </button>
  </div>
{/if}
