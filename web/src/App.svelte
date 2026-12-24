<script lang="ts">
  import { onMount } from 'svelte'
  import { AppState } from './state/appState.svelte'
  import type { Settings } from './state/settings.svelte'
  import Editor from './editor/Editor.svelte'
  import NovelList from './list/NovelList.svelte'
  import SettingsPanel from './ui/SettingsPanel.svelte'
  import Toast from './ui/Toast.svelte'
  import UpdateToast from './ui/UpdateToast.svelte'
  import CommandPalette from './ui/CommandPalette.svelte'
  import HelpOverlay from './ui/HelpOverlay.svelte'
  import Welcome from './ui/Welcome.svelte'
  import ExportOverlay from './ui/ExportOverlay.svelte'
  import { NOVELS_INDEX_KEY } from './repository/LocalStorageNovelRepository'
  import { onCloseRequest } from './ui/closeRequest'
  import { gotoAdjacentEpisode } from './ui/commands'
  import { sc } from './ui/shortcut'

  // First-run greeting — shown once, then remembered.
  const ONBOARDED_KEY = 'noveditor:onboarded:v1'
  let showWelcome = $state(false)

  function dismissWelcome() {
    showWelcome = false
    try {
      localStorage.setItem(ONBOARDED_KEY, '1')
    } catch {
      /* ignore */
    }
  }

  let { settings }: { settings: Settings } = $props()

  const app = new AppState()

  // Collapsible sidebar. Below WIDE_QUERY it folds into an off-canvas overlay; above it, it's an
  // inline panel that can still be folded to give the writing surface the full width. `sidebarOpen`
  // is seeded from the viewport at mount (open when wide, folded when narrow) and re-seeded whenever
  // the breakpoint is crossed, so narrowing the window auto-folds it.
  const WIDE_QUERY = '(min-width: 1024px)'
  let isWide = $state(true)
  let sidebarOpen = $state(true)

  // ⌘K command palette + ? help overlay + export overlay.
  let paletteOpen = $state(false)
  let helpOpen = $state(false)
  let exportOpen = $state(false)
  const overlayOpen = $derived(paletteOpen || helpOpen || exportOpen || showWelcome)

  // The narrow-screen drawer and 集中モード each close on Esc and on Android's back.
  const drawerOpen = $derived(sidebarOpen && !isWide && !settings.focusMode)
  $effect(() => {
    if (drawerOpen) return onCloseRequest(() => (sidebarOpen = false))
  })
  $effect(() => {
    if (settings.focusMode) return onCloseRequest(() => settings.exitFocusMode())
  })

  // Nothing should be lost if the page goes away now: text that couldn't be saved is only on screen.
  const wouldLoseText = $derived(app.unsaved && app.saveStatus === 'error')
  $effect(() => {
    if (!wouldLoseText) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  })

  function toggleSidebar() {
    sidebarOpen = !sidebarOpen
  }

  /** True while focus is in a text field — so bare `?` types a character instead of opening help. */
  function isTypingTarget(e: KeyboardEvent): boolean {
    const t = e.target as HTMLElement | null
    if (t === null) return false
    return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable
  }

  onMount(() => {
    void app.init()

    // Show the first-run greeting once.
    try {
      showWelcome = localStorage.getItem(ONBOARDED_KEY) === null
    } catch {
      showWelcome = false
    }

    // Seed + track the sidebar against the viewport: open when wide, folded when narrow, and
    // re-seed on every breakpoint cross so the editor is prioritized as the window shrinks.
    const mq = window.matchMedia(WIDE_QUERY)
    isWide = mq.matches
    sidebarOpen = mq.matches
    const onBreakpoint = (e: MediaQueryListEvent) => {
      isWide = e.matches
      sidebarOpen = e.matches
    }
    mq.addEventListener('change', onBreakpoint)

    // Leaving (tab closed, app switched, page reloaded) must not cost the last second of typing;
    // coming back, or another window saving, must not leave older text on screen.
    function onVisibility() {
      if (document.visibilityState === 'hidden') void app.persistPending()
      else void app.reloadIfStale()
    }
    const onPageHide = () => void app.persistPending()
    function onStorage(e: StorageEvent) {
      if (e.key === NOVELS_INDEX_KEY) void app.reloadIfStale() // written last on every save
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('storage', onStorage)

    // Global keyboard shortcuts. An open dialog owns its keys (only ⌘K and ⌘S still work).
    //   ⌘K  command palette (toggle)     ?    help (when not typing)
    //   ⌘S  save                         ⌘N   new 話        ⌘⇧N  new 小説
    //   ⌘\  集中モード                    ⌘⌥↑/⌘⌥↓  前の話 / 次の話
    function onKeydown(e: KeyboardEvent) {
      // Bare ? → help. Ignored while typing.
      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (isTypingTarget(e) || overlayOpen) return
        e.preventDefault()
        helpOpen = true
        return
      }

      if (!(e.metaKey || e.ctrlKey)) return
      const k = e.key.toLowerCase()

      // ⌘K opens the palette (works everywhere, even while typing); the palette closes on it.
      if (k === 'k' && !e.altKey) {
        e.preventDefault()
        openPalette()
        return
      }
      if (overlayOpen && k !== 's') return

      // ⌘⌥↑ / ⌘⌥↓ — move between 話 within the open novel.
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault()
        void gotoAdjacentEpisode(app, e.key === 'ArrowDown' ? 1 : -1)
        return
      }
      if (e.altKey) return

      if (k === 's') {
        e.preventDefault()
        void app.saveNow()
      } else if (k === 'n' && e.shiftKey) {
        e.preventDefault()
        void app.createNovel()
      } else if (k === 'n') {
        e.preventDefault()
        void app.createEpisode()
      } else if (k === 'b') {
        e.preventDefault()
        toggleSidebar()
      } else if (k === 'e') {
        e.preventDefault()
        if (app.hasEpisode) exportOpen = true
      } else if (e.key === '\\') {
        e.preventDefault()
        settings.toggleFocusMode()
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => {
      window.removeEventListener('keydown', onKeydown)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('storage', onStorage)
      mq.removeEventListener('change', onBreakpoint)
    }
  })

  /** 本文へ: straight to the writing field when a 話 is open, else to <main>. */
  function skipToWriting(e: MouseEvent) {
    if (!app.hasEpisode) return
    e.preventDefault()
    app.requestFocus('body')
  }

  // After navigating, fold the sidebar only when narrow (on wide it stays open for quick switching).
  function closeSidebar() {
    if (!isWide) sidebarOpen = false
  }

  // The drawer goes first: whatever the search opens would otherwise sit hidden behind it.
  function openPalette() {
    closeSidebar()
    paletteOpen = true
  }
</script>

<a class="skip" href="#main" onclick={skipToWriting}>本文へ</a>

<div class="app" class:focus-mode={settings.focusMode} class:sidebar-open={sidebarOpen}>
  <header class="app-header nv-enter" style="--nv-delay: 0ms">
    <button
      class="icon-btn"
      aria-label={sidebarOpen ? '小説一覧を閉じる' : '小説一覧を開く'}
      aria-expanded={sidebarOpen}
      aria-controls="novel-sidebar"
      title={`小説一覧の表示／非表示 (${sc('B')})`}
      onclick={toggleSidebar}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path
          d="M4 6h16M4 12h16M4 18h16"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        />
      </svg>
    </button>

    <h1 class="wordmark">
      <img class="mark" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="28" height="28" />
      <span class="word">ノヴェディタ</span>
    </h1>

    <div class="header-tools">
      <button class="icon-btn" aria-label="検索と操作" title={`検索と操作 (${sc('K')})`} onclick={openPalette}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="1.7" />
          <path d="m15 15 5 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
      </button>
      <button
        class="icon-btn"
        aria-label="集中モード"
        aria-pressed={settings.focusMode}
        title={`集中モード (${sc('\\')})`}
        onclick={() => settings.toggleFocusMode()}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4M4 15v4a1 1 0 0 0 1 1h4M20 15v4a1 1 0 0 1-1 1h-4"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
          />
        </svg>
      </button>
      <button
        class="icon-btn"
        aria-label="エクスポート"
        title={`エクスポート (${sc('E')})`}
        disabled={!app.hasEpisode}
        onclick={() => (exportOpen = true)}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            d="M12 3v11m0-11 -3.5 3.5M12 3l3.5 3.5M5 14v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <button class="icon-btn" aria-label="ヘルプ" title="ヘルプ (?)" onclick={() => (helpOpen = true)}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.7" />
          <path
            d="M9.4 9.2a2.6 2.6 0 1 1 3.7 2.4c-.8.4-1.1 1-1.1 1.8"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
          />
          <circle cx="12" cy="16.6" r="0.9" fill="currentColor" />
        </svg>
      </button>
      <SettingsPanel {settings} />
    </div>
  </header>

  <div class="layout">
    <div class="sidebar nv-enter" id="novel-sidebar" inert={!sidebarOpen} style="--nv-delay: 60ms">
      <NovelList {app} onNavigate={closeSidebar} />
    </div>

    <main class="main nv-enter" id="main" tabindex="-1" inert={drawerOpen} style="--nv-delay: 120ms">
      <Editor {app} {settings} />
    </main>
  </div>

  {#if sidebarOpen}
    <button
      class="sidebar-backdrop"
      tabindex="-1"
      aria-label="小説一覧を閉じる"
      onclick={() => (sidebarOpen = false)}
    ></button>
  {/if}

  {#if settings.focusMode}
    <button class="btn focus-exit" title="集中モードを終了 (Esc)" onclick={() => settings.exitFocusMode()}>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path
          d="M9 5 5 9m0-4 4 4M15 5l4 4m0-4-4 4M9 19l-4-4m0 4 4-4M15 19l4-4m0 4-4-4"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
        />
      </svg>
      <span>集中モードを終了</span>
    </button>
  {/if}

  <div class="toasts">
    <UpdateToast />
    <Toast {app} />
  </div>

  {#if paletteOpen}
    <CommandPalette
      {app}
      {settings}
      {toggleSidebar}
      onClose={() => (paletteOpen = false)}
      openHelp={() => (helpOpen = true)}
      openExport={() => (exportOpen = true)}
    />
  {/if}

  {#if helpOpen}
    <HelpOverlay onClose={() => (helpOpen = false)} />
  {/if}

  {#if exportOpen}
    <ExportOverlay {app} onClose={() => (exportOpen = false)} />
  {/if}

  {#if showWelcome}
    <Welcome onClose={dismissWelcome} />
  {/if}
</div>

<style>
  .app {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    min-height: 100svh; /* stable small-viewport height: doesn't resize with the mobile address bar, so the in-flow footer never jumps or leaves a gap below it */
    /* Width the list takes beside the editor — the toasts center in what is left. */
    --sidebar-w: 18rem;
  }
  .app:not(.sidebar-open) {
    --sidebar-w: 0px;
  }

  .app-header {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    height: var(--header-h);
    padding: 0 var(--space-3);
    background: var(--surface);
    border-bottom: 1px solid var(--line);
    position: sticky;
    top: 0;
    z-index: 42; /* above the drawer, so the settings panel that hangs from here isn't covered */
  }

  .wordmark {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-size: 1rem;
    font-weight: 400;
    -webkit-user-select: none;
    user-select: none;
  }
  .mark {
    flex-shrink: 0;
    display: block;
    /* favicon.svg already carries its own rounded corners + soft shadow */
  }
  .word {
    font-family: var(--font-wordmark);
    font-weight: 600;
    /* Fluid: full size on desktop/tablet, gently smaller on phones so it stays one tidy line. */
    font-size: clamp(0.95rem, 2.7vw + 0.35rem, 1.25rem);
    letter-spacing: 0.08em;
    line-height: 1.1;
    white-space: nowrap;
    color: var(--ink);
  }

  /* Right-aligned header controls: 集中モード toggle + 設定 gear. */
  .header-tools {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
  }

  /* Phones: compact the chrome so the wordmark isn't cramped between the toggle and the tools. */
  @media (max-width: 30rem) {
    .app-header {
      gap: 0;
      padding: 0 6px;
    }
    .wordmark {
      gap: 6px;
    }
    .mark {
      width: 1.5rem;
      height: 1.5rem;
    }
    .word {
      letter-spacing: 0.04em;
    }
  }
  /* No room for the mark and the name beside six buttons: most phones keep the name … */
  @media (min-width: 22.401rem) and (max-width: 25.7rem) {
    .mark {
      display: none;
    }
    .word {
      font-size: min((100vw - 17.25rem) / 6.24, 2.7vw + 0.35rem); /* 6 letters, 0.04em apart */
    }
  }
  /* … and where even that is too long, the mark stands for the name (still read out). */
  @media (max-width: 22.4rem) {
    .word {
      position: absolute;
      clip-path: inset(50%);
    }
  }

  /* ---- 集中モード (focus mode): hide all chrome, leave only the paper ---- */
  .app.focus-mode .app-header,
  .app.focus-mode .sidebar,
  .app.focus-mode .sidebar-backdrop {
    display: none;
  }
  /* The way out sits where the status bar was; the editor leaves this strip free. */
  .focus-exit {
    position: fixed;
    right: var(--space-4);
    bottom: 5px;
    z-index: 45;
  }
  .app.focus-mode .main {
    padding-bottom: var(--statusbar-h);
  }

  .layout {
    display: flex;
    align-items: stretch;
    flex: 1;
    min-height: 0;
  }

  /*
   * ≥1024px (WIDE_QUERY): the sidebar is an INLINE panel that pushes the editor and folds to zero
   * width so the canvas can take the full width. It stays put while a long preview scrolls. Below
   * 1024px it becomes an off-canvas DRAWER that slides over the editor (with a tap-to-close
   * backdrop) — opening 小説一覧 never crushes the writing surface on a phone. (The script already
   * defaults it folded below WIDE_QUERY.) Folded, it is `visibility: hidden` as well as `inert`.
   */
  .sidebar {
    position: sticky;
    top: var(--header-h);
    align-self: flex-start;
    width: var(--sidebar-w);
    height: calc(100vh - var(--header-h));
    height: calc(100svh - var(--header-h));
    flex-shrink: 0;
    border-right: 1px solid var(--line);
    background: var(--surface);
    overflow: hidden auto;
    overscroll-behavior: contain;
    transition:
      width 0.22s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.18s ease,
      visibility 0s;
  }
  .app:not(.sidebar-open) .sidebar {
    opacity: 0;
    visibility: hidden;
    border-right-width: 0;
    transition-delay: 0s, 0s, 0.22s; /* hide only once it has folded away */
  }

  /* Tap-to-close scrim — only rendered while the drawer is open, only shown below WIDE_QUERY. */
  .sidebar-backdrop {
    display: none;
  }

  @media (max-width: 1023.98px) {
    .app {
      /* The drawer overlays rather than pushes, so the editor is always full width
         (toasts then center on the whole canvas, not a phantom sidebar column). */
      --sidebar-w: 0px;
    }
    .sidebar,
    .app:not(.sidebar-open) .sidebar {
      position: fixed;
      bottom: 0;
      left: 0;
      align-self: stretch;
      width: min(20rem, 88vw);
      height: auto;
      z-index: 40;
      opacity: 1;
      /* nv-enter animates `transform` (translateY) with fill:both, which would permanently
         override the off-canvas translateX below and leave the drawer stuck on-screen. Disable
         the entrance animation here so the drawer can actually slide in/out and hide when closed. */
      animation: none;
      transition:
        transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
        visibility 0s;
    }
    .sidebar {
      box-shadow: var(--shadow-lg);
    }
    .app:not(.sidebar-open) .sidebar {
      transform: translateX(-100%);
      box-shadow: none;
      transition-delay: 0s, 0.24s;
    }
    .sidebar-backdrop {
      display: block;
      position: fixed;
      inset: var(--header-h) 0 0 0;
      z-index: 39;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: rgba(20, 18, 24, 0.34);
      scale: 1 !important; /* a scrim, not a button to press in */
      animation: nv-fade 0.18s ease both;
    }
  }

  .main {
    flex: 1;
    min-width: 0;
    display: flex;
  }
  .main:focus {
    outline: none; /* only ever focused by the skip link, to move the reading position */
  }

  /* Staggered entrance honoring per-element delay. */
  .nv-enter {
    animation-delay: var(--nv-delay, 0ms);
  }

  /* Both toasts stack here: centered within the editor area, clear of the status bar. */
  .toasts {
    position: fixed;
    left: var(--sidebar-w);
    right: 0;
    bottom: calc(var(--statusbar-h) + var(--space-3));
    z-index: 41;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-3);
    pointer-events: none;
  }
</style>
