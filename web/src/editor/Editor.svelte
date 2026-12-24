<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { countStats, type DocumentStats } from 'noveditor-core'
  import type { AppState } from '../state/appState.svelte'
  import type { Settings } from '../state/settings.svelte'
  import { loadPos, savePos } from '../state/positionStore'
  import { centerCaret } from './typewriter'
  import Preview from './Preview.svelte'
  import { sc } from '../ui/shortcut'

  let { app, settings }: { app: AppState; settings: Settings } = $props()

  // IME composition guard: while composing we must NOT recompute stats (US-001 AC).
  let composing = $state(false)
  let stats = $state<DocumentStats>(countStats(''))

  let titleEl = $state<HTMLInputElement | null>(null)
  let bodyEl = $state<HTMLTextAreaElement | null>(null)

  // Per-話(episode) notes: お知らせ(前書き) / あとがき(後書き). Local show flags drive the quiet
  // ＋ affordance while a note is empty; element refs let the ＋ button drop the caret in.
  let foreEl = $state<HTMLTextAreaElement | null>(null)
  let afterEl = $state<HTMLTextAreaElement | null>(null)
  let showFore = $state(false)
  let showAfter = $state(false)

  // 編集 ⇄ プレビュー (ruby) view mode — editor-local, resets to edit on reload.
  let mode = $state<'edit' | 'preview'>('edit')
  let leafEl = $state<HTMLSpanElement | null>(null)

  // The marker turns over to the other side like a page (after "Leaf Tabs", UI Moments, MIT).
  function setMode(next: 'edit' | 'preview'): void {
    if (next === mode) return
    persistPos() // the field is about to go away; the caret comes back with it
    mode = next
    if (prefersReducedMotion()) return
    const side = next === 'preview' ? -1 : 1
    leafEl?.animate(
      [
        { transform: `translateX(${side * 100}%) rotateY(0deg)`, filter: 'brightness(1)' },
        {
          transform: `translateX(${side * 50}%) translateZ(14px) rotateY(${side * 90}deg) scaleY(1.08)`,
          filter: 'brightness(0.86)',
          offset: 0.5,
        },
        { transform: `translateX(0) rotateY(${side * 180}deg)`, filter: 'brightness(1)' },
      ],
      { duration: 340, easing: 'cubic-bezier(.45,.05,.25,1)' },
    )
  }

  // 原稿用紙換算: 400字詰め。空行は特別扱いしない（MVP）。
  const pageCount = $derived(Math.ceil(stats.charCount / 400))

  // Session character count: baseline = charCount when the current manuscript was opened
  // (or page load). Switching manuscripts re-baselines; the reset control re-baselines on demand.
  let sessionBaseline = $state(0)
  let baselineId: string | null = null
  const sessionDelta = $derived(stats.charCount - sessionBaseline)
  const sessionLabel = $derived(
    `${sessionDelta >= 0 ? '＋' : '−'}${Math.abs(sessionDelta).toLocaleString()}文字`,
  )

  function prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      !!window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
  }

  // Recompute stats whenever the body changes — but skip while an IME composition is active.
  // When composition ends, `composing` flips to false and this effect reruns, picking up the
  // committed text.
  $effect(() => {
    const text = app.body
    if (composing) return
    stats = countStats(text)
  })

  // Re-baseline the session counter when the 話(episode) changes (untrack body so typing doesn't
  // reset it — only an id change matters).
  $effect(() => {
    const id = app.currentEpisodeId
    if (id === baselineId) return
    baselineId = id
    sessionBaseline = untrack(() => countStats(app.body).charCount)
  })

  // Move focus when the app requests it (after new / switch). queueMicrotask lets any
  // pending DOM/overlay updates settle first.
  $effect(() => {
    const sig = app.focusSignal
    if (sig === 0) return
    const target = app.focusTarget
    queueMicrotask(() => {
      const el = target === 'title' ? titleEl : bodyEl
      el?.focus()
    })
  })

  // ---- Per-話(episode) caret/scroll position memory ----
  // Restore on open/switch, and when the field is mounted again after プレビュー. New episodes have
  // no saved position, so they naturally start at top (never fighting the focus-on-new behavior).
  // rAF runs after the focus microtask, so the restored caret/scroll is the final word.
  let restoredId: string | null = null
  let restoredEl: HTMLTextAreaElement | null = null
  $effect(() => {
    const id = app.currentEpisodeId
    const el = bodyEl
    if (id === restoredId && el === restoredEl) return
    restoredId = id
    restoredEl = el
    if (id === null || el === null) return
    const pos = loadPos(id)
    if (!pos) return
    requestAnimationFrame(() => {
      try {
        el.setSelectionRange(pos.selStart, pos.selEnd)
      } catch {
        /* indices may exceed shorter bodies — ignore */
      }
      el.scrollTop = pos.scrollTop
    })
  })

  // Reset the per-話 note affordances when the episode changes. An empty note starts collapsed
  // (the ＋ affordance); a note that already carries text starts expanded, so clearing it
  // mid-edit keeps the field mounted (collapse is owned by the blur handler in BOTH cases).
  let notesEpisodeId: string | null = null
  $effect(() => {
    const id = app.currentEpisodeId
    if (id === notesEpisodeId) return
    notesEpisodeId = id
    showFore = untrack(() => app.foreNote.length > 0)
    showAfter = untrack(() => app.afterNote.length > 0)
  })

  function persistPos(): void {
    const id = app.currentEpisodeId
    const el = bodyEl
    if (!id || !el) return
    savePos(id, {
      scrollTop: el.scrollTop,
      selStart: el.selectionStart,
      selEnd: el.selectionEnd,
    })
  }

  // Debounced scroll persistence (~300ms).
  let scrollTimer: ReturnType<typeof setTimeout> | null = null
  function onBodyScroll(): void {
    if (scrollTimer) clearTimeout(scrollTimer)
    scrollTimer = setTimeout(() => {
      scrollTimer = null
      persistPos()
    }, 300)
  }

  onMount(() => {
    function onVisibility(): void {
      if (document.visibilityState === 'hidden') persistPos()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      if (scrollTimer) clearTimeout(scrollTimer)
    }
  })

  // With no 話 open there is nowhere to save to, so the writing fields are not offered at all —
  // only the way to start (the built-in guide still sits in the list, openable).
  const firstTime = $derived(app.userNovels.length === 0)

  // Breadcrumb: 小説名 › 話タイトル — the current location.
  const novelLabel = $derived(app.novelTitle.trim().length > 0 ? app.novelTitle : '（無題の小説）')
  const episodeLabel = $derived(app.title.trim().length > 0 ? app.title : '（無題）')

  function onEdited() {
    app.markEdited()
  }

  // Enter in the title moves on to the text (but not the Enter that confirms a conversion).
  function onTitleKeydown(e: KeyboardEvent) {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return
    e.preventDefault()
    bodyEl?.focus()
  }

  // Reveal a collapsed note and drop the caret into it (queueMicrotask lets the textarea mount).
  function openFore() {
    showFore = true
    queueMicrotask(() => foreEl?.focus())
  }
  function openAfter() {
    showAfter = true
    queueMicrotask(() => afterEl?.focus())
  }

  // On blur, gently collapse a blank note back to the ＋ affordance (trim, to match the preview's
  // whitespace-only handling — a spaces-only note shouldn't keep the field open).
  function collapseForeIfEmpty() {
    if (app.foreNote.trim().length === 0) showFore = false
  }
  function collapseAfterIfEmpty() {
    if (app.afterNote.trim().length === 0) showAfter = false
  }

  // Body edits also drive typewriter scrolling (when enabled, and not mid-IME-composition).
  function onBodyInput() {
    app.markEdited()
    if (settings.typewriter && !composing && bodyEl) {
      const el = bodyEl
      requestAnimationFrame(() => centerCaret(el, prefersReducedMotion()))
    }
  }

  function resetSession() {
    sessionBaseline = stats.charCount
  }

  function onCompositionStart() {
    composing = true
  }

  function onCompositionEnd() {
    composing = false
    // Re-center after the committed IME text lands.
    if (settings.typewriter && bodyEl) {
      const el = bodyEl
      requestAnimationFrame(() => centerCaret(el, prefersReducedMotion()))
    }
  }

  const statusLabel: Record<string, string> = {
    idle: '保存済み',
    dirty: '未保存',
    saving: '保存中…',
    saved: '保存済み',
    error: '保存できません',
  }
</script>

<section class="editor">
  {#if app.errorMessage}
    <p class="error" role="alert">{app.errorMessage}</p>
  {/if}

  {#if !app.hasEpisode}
    <div class="empty-state nv-enter">
      <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="48" height="48" />
      {#if firstTime}
        <h2><span class="ph">最初の小説を</span><span class="ph">始めましょう</span></h2>
        <p>
          <span class="ph">思いついた一行から、</span><span class="ph">すぐに書き始められます。</span><br />
          <span class="ph">一話完結でも、</span><span class="ph">連載でも。</span>
        </p>
        <button class="btn main" onclick={() => app.createNovel()}>最初の小説を始める</button>
        <p class="empty-hint">
          <span class="ph">右上の <kbd>?</kbd> から、</span><span class="ph">いつでも使い方を</span><span class="ph">確認できます。</span>
        </p>
      {:else}
        <h2><span class="ph">この小説には、</span><span class="ph">まだ話がありません</span></h2>
        <button class="btn main" onclick={() => app.createEpisode()}>話を追加する</button>
      {/if}
    </div>
  {:else}
    {#if !settings.focusMode}
      <div class="toolbar">
        <nav class="breadcrumb" aria-label="現在地">
          <span class="crumb novel" title={novelLabel}>{novelLabel}</span>
          <span class="sep" aria-hidden="true">›</span>
          <span class="crumb episode" title={episodeLabel}>{episodeLabel}</span>
        </nav>
        <div class="seg mode" role="group" aria-label="表示の切り替え">
          <span class="leaf" class:right={mode === 'preview'} bind:this={leafEl} aria-hidden="true"></span>
          <button aria-pressed={mode === 'edit'} onclick={() => setMode('edit')}>編集</button>
          <button aria-pressed={mode === 'preview'} onclick={() => setMode('preview')}>プレビュー</button>
        </div>
      </div>
    {/if}

    {#if mode === 'preview'}
      <Preview
        body={app.body}
        title={app.title}
        foreNote={app.foreNote}
        afterNote={app.afterNote}
        novelForeNote={app.novelForeNote}
        novelAfterNote={app.novelAfterNote}
      />
    {:else}
      <div class="page">
        <input
          class="title"
          type="text"
          placeholder="話タイトル"
          aria-label="話タイトル"
          enterkeyhint="next"
          bind:this={titleEl}
          bind:value={app.title}
          oninput={onEdited}
          onkeydown={onTitleKeydown}
          oncompositionstart={onCompositionStart}
          oncompositionend={onCompositionEnd}
        />

        {#if app.foreNote.length > 0 || showFore}
          <div class="note">
            <span class="note-caption">お知らせ</span>
            <textarea
              class="note-area"
              aria-label="お知らせ（前書き）"
              placeholder="この話の冒頭に表示（お知らせ・前書き）"
              bind:this={foreEl}
              bind:value={app.foreNote}
              oninput={() => app.markEdited()}
              onblur={collapseForeIfEmpty}
            ></textarea>
          </div>
        {:else}
          <button class="note-add" type="button" onclick={openFore}>＋ お知らせ</button>
        {/if}

        <textarea
          class="body"
          placeholder="本文をここに書き始める…"
          aria-label="本文"
          bind:this={bodyEl}
          bind:value={app.body}
          oninput={onBodyInput}
          onscroll={onBodyScroll}
          onblur={persistPos}
          oncompositionstart={onCompositionStart}
          oncompositionend={onCompositionEnd}
        ></textarea>

        {#if app.afterNote.length > 0 || showAfter}
          <div class="note">
            <span class="note-caption">あとがき</span>
            <textarea
              class="note-area"
              aria-label="あとがき（後書き）"
              placeholder="この話の末尾に表示（あとがき）"
              bind:this={afterEl}
              bind:value={app.afterNote}
              oninput={() => app.markEdited()}
              onblur={collapseAfterIfEmpty}
            ></textarea>
          </div>
        {:else}
          <button class="note-add" type="button" onclick={openAfter}>＋ あとがき</button>
        {/if}
      </div>
    {/if}

    {#if !settings.focusMode}
      <footer class="statusbar">
        <div class="counts">
          <p class="total">
            <span class="count-main"><strong>{stats.charCount.toLocaleString()}</strong>文字</span>
            <span class="count-sub" title="400字詰めの原稿用紙に換算した枚数">原稿用紙{pageCount.toLocaleString()}枚</span>
          </p>
          <button
            class="count-session"
            onclick={resetSession}
            aria-label={`開いてから書いた文字数 ${sessionLabel}（押すと0に戻ります）`}
            title="開いてから書いた文字数（押すと0に戻ります）"
          >
            <span><span class="hide-narrow">今回 </span>{sessionLabel}</span>
          </button>
          <span class="count-sub hide-narrow">空白を除いて {stats.charCountNoWhitespace.toLocaleString()}文字</span>
          <span class="count-sub hide-narrow">{stats.lineCount.toLocaleString()}行</span>
        </div>

        <div class="save-area">
          <span class="save-status" data-status={app.saveStatus}>
            <!-- Each save pops the dot once: the answer to pressing 保存 when all was saved already. -->
            {#key app.lastSavedAt}<span class="dot" aria-hidden="true"></span>{/key}
            <span class="save-label">{statusLabel[app.saveStatus]}</span>
          </span>
          <button class="btn save" onclick={() => app.saveNow()} title={`保存 (${sc('S')})`}>保存</button>
        </div>
      </footer>
    {/if}
  {/if}
</section>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  /* ---- Failure notice: above the text in every view, until a save succeeds ---- */
  .error {
    margin: var(--space-3) auto 0;
    width: calc(100% - var(--space-4) * 2);
    max-width: var(--reading-measure);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--danger);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--danger);
    font-size: 0.95rem;
    line-height: 1.7;
  }

  /* ---- Top toolbar: where you are + 編集 ⇄ プレビュー ---- */
  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    width: 100%;
    max-width: calc(var(--reading-measure) + var(--space-6) * 2);
    margin: 0 auto;
    padding: var(--space-2) var(--space-6) 0;
    box-sizing: border-box;
    background-color: var(--paper);
    background-image: var(--paper-grain, none);
    background-size: var(--paper-grain-size, auto);
  }

  /* ---- Breadcrumb: 小説名 › 話タイトル (current location) ---- */
  .breadcrumb {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    min-width: 0;
    font-size: 0.875rem;
    color: var(--ink-muted);
  }
  .breadcrumb .crumb {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .breadcrumb .crumb.novel {
    color: var(--ink-soft);
  }
  .breadcrumb .crumb.episode {
    color: var(--accent-strong);
    font-weight: 500;
  }
  .breadcrumb .sep {
    flex-shrink: 0;
  }

  /* One marker that turns over, instead of one per button. */
  .mode {
    flex-shrink: 0;
    perspective: 260px;
  }
  .mode button::before {
    display: none;
  }
  .leaf {
    left: 3px;
    right: auto;
    width: calc(50% - 3px);
    border-radius: var(--radius-sm);
  }
  .leaf.right {
    translate: 100% 0;
  }

  /* ---- Writing surface: a centered "paper" page ---- */
  .page {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: calc(var(--reading-measure) + var(--space-6) * 2);
    margin: 0 auto;
    padding: var(--space-4) var(--space-6) var(--space-2);
    box-sizing: border-box;
  }

  .title {
    width: 100%;
    border: none;
    background: transparent;
    padding: var(--space-2) 0;
    font-family: var(--font-body);
    font-size: clamp(1.4rem, 3vw + 0.8rem, 1.7rem);
    font-weight: 500;
    line-height: 1.4;
    color: var(--ink);
    border-bottom: 2px solid transparent;
    border-radius: 0;
    transition: border-color 0.18s ease;
  }
  .title::placeholder {
    color: var(--ink-muted);
    font-weight: 400;
  }
  /* Calm accent underline on focus (pointer and keyboard); no box ring on the writing fields. */
  .title:focus,
  .title:focus-visible {
    border-bottom-color: var(--accent);
    outline: none;
  }

  .body {
    flex: 1;
    min-height: 30svh; /* svh to match the app shell — avoids tipping the page into overflow on mobile */
    width: 100%;
    border: none;
    outline: none;
    resize: none;
    background: transparent;
    padding: var(--space-2) 0 var(--space-4);
    font-family: var(--font-body);
    font-size: var(--editor-font-size, 1.12rem);
    line-height: var(--body-line-height);
    letter-spacing: 0.02em;
    color: var(--ink);
  }
  .body::placeholder {
    color: var(--ink-muted);
  }
  /* The writing surface is a borderless "page" — no focus frame; the caret signals focus. */
  .body:focus,
  .body:focus-visible {
    outline: none;
  }

  /* ---- Per-話 notes: お知らせ(前書き) / あとがき(後書き) — quiet, secondary to 本文.
     The same inset box as in the preview. ---- */
  .note {
    display: flex;
    flex-direction: column;
    margin: var(--space-2) 0;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    transition: border-color 0.18s ease;
  }
  .note:focus-within {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .note-caption {
    font-size: 0.8rem;
    font-weight: 500;
    color: var(--ink-muted);
  }
  .note-area {
    width: 100%;
    min-height: 3.2rem;
    border: none;
    outline: none;
    resize: vertical;
    background: transparent;
    padding: 0;
    font-family: var(--font-body);
    font-size: 1rem;
    line-height: 1.7;
    color: var(--ink-soft);
  }
  .note-area::placeholder {
    color: var(--ink-muted);
  }
  .note-area:focus,
  .note-area:focus-visible {
    outline: none;
  }
  /* Quiet ＋ affordance shown while a note is empty and collapsed. */
  .note-add {
    align-self: flex-start;
    flex-shrink: 0;
    margin-left: calc(var(--space-2) * -1); /* line the label up with the text */
    padding: 0 var(--space-2);
    border: none;
    background: transparent;
    color: var(--ink-muted);
  }
  @media (hover: hover) {
    .note-add:hover {
      color: var(--accent-strong);
      background: var(--surface-sunken);
    }
  }

  /* ---- Nothing open ---- */
  .empty-state {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    text-align: center;
    padding: var(--space-5) var(--space-4);
  }
  .empty-state h2 {
    font-family: var(--font-serif);
    font-size: 1.4rem;
    font-weight: 600;
    color: var(--ink);
  }
  .empty-state p {
    color: var(--ink-soft);
    line-height: 1.7;
  }
  .empty-state .btn {
    margin-top: var(--space-2);
  }
  .empty-state .empty-hint {
    margin-top: var(--space-3);
    font-size: 0.95rem;
    color: var(--ink-muted);
  }
  .empty-hint kbd {
    display: inline-block;
    min-width: 1.4rem;
    padding: 0.05rem 0.35rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    color: var(--ink-soft);
    font-family: var(--font-sans);
    font-size: 0.8rem;
    text-align: center;
  }

  /* ---- Status bar ---- */
  .statusbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    min-height: var(--statusbar-h);
    padding: 0 var(--space-5);
    border-top: 1px solid var(--line);
    background: var(--surface);
  }

  .counts {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    min-width: 0;
  }
  .total {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
    white-space: nowrap;
  }
  .count-main {
    font-size: 0.8rem;
    color: var(--ink-soft);
  }
  .count-main strong {
    margin-right: 0.15rem;
    font-size: 1.25rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
  }
  .count-sub {
    font-size: 0.8rem;
    color: var(--ink-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  /* Session-written counter doubles as its own reset button; only the inner chip is drawn. */
  .count-session {
    flex-shrink: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent-strong);
    white-space: nowrap;
  }
  .count-session > span {
    display: block;
    padding: 0.25rem var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--accent-wash);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    transition: box-shadow 0.16s ease;
  }
  @media (hover: hover) {
    .count-session:hover > span {
      box-shadow: inset 0 0 0 1px var(--accent);
    }
  }

  .save-area {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    gap: var(--space-3);
  }
  .save-status {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.8rem;
    color: var(--ink-soft);
    white-space: nowrap;
  }
  .dot {
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 50%;
    background: var(--ink-muted);
    flex-shrink: 0;
    animation: nv-saved 0.35s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .save-status[data-status='idle'] .dot,
  .save-status[data-status='saved'] .dot {
    background: var(--ok);
  }
  .save-status[data-status='dirty'] .dot {
    background: var(--warn);
  }
  .save-status[data-status='error'] .dot {
    background: var(--danger);
  }
  .save-status[data-status='error'] .save-label {
    color: var(--danger);
  }

  @keyframes nv-saved {
    40% {
      scale: 1.9;
    }
  }

  /* While a long preview scrolls, keep the way back to 編集 in reach — and, where there is room to
     spare, the status bar. (Not on a phone held sideways: the text needs that height.) */
  @media (min-height: 30rem) {
    .toolbar {
      position: sticky;
      top: var(--header-h);
      z-index: 5;
    }
  }
  @media (min-height: 30rem) and (min-width: 720.02px) {
    .statusbar {
      position: sticky;
      bottom: 0;
      z-index: 5;
    }
  }

  @media (max-width: 720px) {
    .page {
      padding: var(--space-1) var(--space-4) 0;
    }
    .toolbar {
      padding: var(--space-1) var(--space-4) 0;
    }
    .statusbar {
      gap: var(--space-2);
      padding: 0 var(--space-3);
    }
    .counts,
    .save-area {
      gap: var(--space-2);
    }
    /* Reclaim room for 枚数 + session count on small screens. */
    .hide-narrow {
      display: none;
    }
    .total {
      flex-direction: column;
      gap: 0;
      line-height: 1.25;
    }
    .count-main strong {
      font-size: 1.1rem;
    }
    .save {
      padding: 0 var(--space-3);
    }
  }

  /* Phones: the title is right below, so the breadcrumb keeps only the novel. */
  @media (max-width: 480px) {
    .breadcrumb .sep,
    .breadcrumb .episode {
      display: none;
    }
    .statusbar:has([data-status='error']) .count-session {
      display: none;
    }
  }
  @media (max-width: 22.4rem) {
    .count-session {
      display: none;
    }
  }
</style>
