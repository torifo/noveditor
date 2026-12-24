<script lang="ts">
  import type { AppState } from '../state/appState.svelte'
  import type { Settings } from '../state/settings.svelte'
  import type { EpisodeSearchHit } from '../repository/NovelRepository'
  import { buildCommands, filterCommands, type Command } from './commands'
  import Dialog from './Dialog.svelte'

  let {
    app,
    settings,
    onClose,
    openHelp,
    toggleSidebar,
    openExport,
  }: {
    app: AppState
    settings: Settings
    onClose: () => void
    openHelp: () => void
    toggleSidebar: () => void
    openExport: () => void
  } = $props()

  let query = $state('')
  let hits = $state<EpisodeSearchHit[]>([])
  let activeIndex = $state(0)

  // Commands re-filter synchronously as you type (and re-read enabled()).
  // ctx is built inside the derived closure so it reads the live props.
  const commands = $derived(
    filterCommands(buildCommands({ app, settings, openHelp, toggleSidebar, openExport }), query),
  )

  // A flat list (commands first, then search hits) so arrow-key navigation spans both groups.
  type Item =
    | { kind: 'command'; command: Command }
    | { kind: 'hit'; hit: EpisodeSearchHit }
  const items = $derived<Item[]>([
    ...commands.map((command) => ({ kind: 'command', command }) as Item),
    ...hits.map((hit) => ({ kind: 'hit', hit }) as Item),
  ])

  // Body/title full-text search is async + debounced; a cleanup guards against races.
  $effect(() => {
    const q = query.trim()
    if (q === '') {
      hits = []
      return
    }
    let cancelled = false
    const t = setTimeout(async () => {
      const r = await app.search(q)
      if (!cancelled) hits = r
    }, 120)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  })

  // Reset the highlight to the top whenever the query changes.
  $effect(() => {
    void query
    activeIndex = 0
  })

  // Keep the highlight in range as results shrink.
  $effect(() => {
    if (activeIndex > items.length - 1) activeIndex = Math.max(0, items.length - 1)
  })

  function displayTitle(t: string, fallback = '（無題）'): string {
    return t.trim().length > 0 ? t : fallback
  }

  async function runItem(item: Item | undefined, close: () => void): Promise<void> {
    if (!item) return
    close()
    if (item.kind === 'command') {
      await item.command.run()
    } else {
      await app.goToEpisode(item.hit.novelId, item.hit.episodeId)
    }
  }

  function onInputKeydown(e: KeyboardEvent, close: () => void): void {
    // Enter / arrows belong to the Japanese conversion while one is in progress (229: Safari).
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = activeIndex + (e.key === 'ArrowDown' ? 1 : -1)
      activeIndex = Math.min(Math.max(next, 0), items.length - 1)
      document.getElementById(`cp-item-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      void runItem(items[activeIndex], close)
    }
  }

  const commandCount = $derived(commands.length)
</script>

<Dialog
  title="検索と操作"
  head={false}
  top
  openedBy={(e) => (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k'}
  {onClose}
>
  {#snippet children(close)}
    <div class="search">
      <input
        bind:value={query}
        class="query"
        type="text"
        placeholder="本文・題名・操作をさがす"
        aria-label="本文・題名・操作をさがす"
        role="combobox"
        aria-expanded="true"
        aria-controls="cp-results"
        aria-activedescendant={items.length > 0 ? `cp-item-${activeIndex}` : undefined}
        onkeydown={(e) => onInputKeydown(e, close)}
        autocomplete="off"
        spellcheck="false"
      />
      <button type="button" class="icon-btn bare" aria-label="検索と操作を閉じる" onclick={close}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <div class="results" id="cp-results" role="listbox">
      {#if items.length === 0}
        <p class="empty">
          <span class="ph">見つかりませんでした。</span><span class="ph">別の言葉でお試しください。</span>
        </p>
      {/if}

      {#if commandCount > 0}
        <p class="group-label">操作</p>
        {#each commands as command, i (command.id)}
          <button
            type="button"
            class="row"
            id={`cp-item-${i}`}
            class:active={activeIndex === i}
            role="option"
            aria-selected={activeIndex === i}
            tabindex="-1"
            onpointerenter={() => (activeIndex = i)}
            onclick={() => void runItem({ kind: 'command', command }, close)}
          >
            <span class="row-label">{command.label}</span>
            {#if command.hint}<kbd class="hint for-keys">{command.hint}</kbd>{/if}
          </button>
        {/each}
      {/if}

      {#if hits.length > 0}
        <p class="group-label">見つかった話</p>
        {#each hits as hit, i (hit.episodeId)}
          {@const idx = commandCount + i}
          <button
            type="button"
            class="row hit"
            id={`cp-item-${idx}`}
            class:active={activeIndex === idx}
            role="option"
            aria-selected={activeIndex === idx}
            tabindex="-1"
            onpointerenter={() => (activeIndex = idx)}
            onclick={() => void runItem({ kind: 'hit', hit }, close)}
          >
            <span class="hit-main">
              <span class="hit-title">{displayTitle(hit.episodeTitle)}</span>
              <span class="hit-novel">{displayTitle(hit.novelTitle, '（無題の小説）')}</span>
            </span>
            {#if hit.snippet}<span class="hit-snippet">{hit.snippet}</span>{/if}
          </button>
        {/each}
      {/if}
    </div>
  {/snippet}
</Dialog>

<style>
  .search {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    padding-right: var(--space-2);
    border-bottom: 2px solid var(--line);
    background: var(--surface);
  }
  .search:focus-within {
    border-bottom-color: var(--accent);
  }
  .query {
    flex: 1;
    min-width: 0;
    border: none;
    background: none;
    padding: var(--space-4) 0 var(--space-4) var(--space-5);
    font-size: 1.05rem;
    color: var(--ink);
    outline: none;
  }
  .query::placeholder {
    color: var(--ink-muted);
  }

  .results {
    padding: var(--space-2);
  }

  .group-label {
    margin: var(--space-2) var(--space-3) var(--space-1);
    font-size: 0.8rem;
    color: var(--ink-muted);
  }

  .empty {
    margin: var(--space-5);
    text-align: center;
    color: var(--ink-muted);
    font-size: 0.9rem;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    scroll-margin: 4.5rem 0 var(--space-2); /* clear of the sticky search field */
    padding: var(--space-2) var(--space-3);
    border: 0;
    background: none;
    color: var(--ink);
    text-align: left;
  }
  .row.active {
    background: var(--accent-wash);
    color: var(--accent-strong);
  }

  .row-label,
  .hit-title {
    font-size: 1rem;
  }
  .row-label,
  .hit-main,
  .hit-snippet {
    font-weight: 400;
  }
  .row-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hint {
    flex-shrink: 0;
    font-family: var(--font-sans);
    font-size: 0.8rem;
    color: var(--ink-soft);
    background: var(--surface-sunken);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    padding: 0.05rem 0.4rem;
  }
  .row.active .hint {
    color: var(--accent-strong);
  }

  /* Search-hit rows are two-line: title + novel, then a muted snippet. */
  .row.hit {
    flex-direction: column;
    align-items: stretch;
    gap: 0.15rem;
  }
  .hit-main {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
    min-width: 0;
  }
  .hit-title {
    flex-shrink: 0;
    max-width: 60%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hit-novel {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.8rem;
    color: var(--ink-muted);
  }
  .hit-snippet {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.8rem;
    color: var(--ink-soft);
  }
  .row.hit.active .hit-novel,
  .row.hit.active .hit-snippet {
    color: var(--accent-strong);
  }
</style>
