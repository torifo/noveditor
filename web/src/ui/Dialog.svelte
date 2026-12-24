<script lang="ts">
  import type { Snippet } from 'svelte'

  // The one modal frame behind welcome / help / export / palette. A native <dialog>: the browser
  // keeps focus inside, closes on Esc and on Android's back, and returns focus to where the writer was.
  let {
    title,
    head = true,
    top = false,
    openedBy,
    onClose,
    children,
  }: {
    title: string
    /** Show the title bar with its close button. */
    head?: boolean
    /** Pin near the top (search) instead of centering. */
    top?: boolean
    /** Matches the shortcut that opens this dialog — pressing it again closes it. */
    openedBy?: (e: KeyboardEvent) => boolean
    onClose: () => void
    children: Snippet<[close: () => void]>
  } = $props()

  let el: HTMLDialogElement
  let pressedOutside = false

  // Always leave through close(): it is what returns focus. `onclose` then unmounts us.
  const close = () => el.close()

  $effect(() => el.showModal())
</script>

<!-- Outside = the dialog element itself (its content covers the rest). Both press and release must
     be outside, so dragging a text selection out of the card doesn't close it. -->
<dialog
  bind:this={el}
  class:top
  class:greeting={!head && !top}
  aria-label={title}
  onclose={onClose}
  onkeydown={(e) => {
    if (!openedBy?.(e)) return
    e.preventDefault()
    e.stopPropagation()
    close()
  }}
  onpointerdown={(e) => (pressedOutside = e.target === el)}
  onclick={(e) => {
    if (pressedOutside && e.target === el) close()
  }}
>
  <div>
    {#if head}
      <header class="head">
        <h2>{title}</h2>
        <button class="icon-btn" aria-label={`${title}を閉じる`} onclick={close}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              d="M6 6l12 12M18 6L6 18"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </header>
    {/if}
    {@render children(close)}
  </div>
</dialog>

<style>
  dialog {
    --pad: var(--space-5); /* side padding shared with the content */
    width: min(100% - var(--space-5), 34rem);
    max-height: 85vh;
    max-height: 85svh;
    padding: 0;
    overflow: auto;
    overscroll-behavior: contain;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-lg);
    animation: nv-fade-up 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  dialog.top {
    margin-top: 12vh;
    max-height: 70vh;
  }
  dialog.greeting {
    width: min(100% - var(--space-5), 27rem);
  }
  @media (max-width: 30rem) {
    dialog {
      --pad: var(--space-4);
    }
  }
  dialog::backdrop {
    background: rgba(35, 32, 43, 0.28);
    animation: nv-fade 0.2s ease both;
  }

  .head {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-2) var(--space-3) var(--space-2) var(--pad);
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }
  h2 {
    font-family: var(--font-serif);
    font-size: 1.15rem;
    font-weight: 600;
  }
</style>
