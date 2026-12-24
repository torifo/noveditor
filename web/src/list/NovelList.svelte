<script lang="ts">
  import type { AppState } from '../state/appState.svelte'
  import { isSampleNovel } from '../state/sampleNovel'

  let { app, onNavigate }: { app: AppState; onNavigate?: () => void } = $props()

  // Inline novel-info editor (one novel at a time): title, synopsis, and the 小説共通の「お知らせ」
  // (全話の冒頭) / 「あとがき」(全話の末尾). It reaches the novel only on 保存, so a copy is kept
  // aside until then — closing the page half-way must not lose it.
  interface Draft {
    id: string
    title: string
    synopsis: string
    foreNote: string
    afterNote: string
  }
  const DRAFT_KEY = 'noveditor:novel-info-draft'
  let draft = $state<Draft | null>(loadDraft())
  let draftFailed = $state(false)

  function loadDraft(): Draft | null {
    try {
      return JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Draft | null
    } catch {
      return null
    }
  }
  $effect(() => {
    try {
      if (draft === null) localStorage.removeItem(DRAFT_KEY)
      else localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    } catch {
      /* best-effort — 保存 reports its own failure */
    }
  })

  /** "12/23 23:26"; the year only when it isn't this one ("2025/12/23"). */
  function formatDate(ts: number): string {
    const d = new Date(ts)
    return d.getFullYear() === new Date().getFullYear()
      ? d.toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })
      : d.toLocaleDateString('ja-JP')
  }

  function displayTitle(title: string, fallback = '（無題）'): string {
    return title.trim().length > 0 ? title : fallback
  }
  // 小説名の無題は「（無題の小説）」で区別する（話の無題＝「（無題）」）。
  const NOVEL_UNTITLED = '（無題の小説）'

  // Navigating folds the drawer first: the editor behind it can't take focus while covered.
  //
  // Clicking a novel opens it (and its default 話). A single-話 novel opens that 話 directly
  // (single-novel optimization); a multi-話 novel additionally expands its 話 list.
  function onOpenNovel(id: string) {
    onNavigate?.()
    void app.openNovel(id)
  }

  function onOpenEpisode(id: string) {
    onNavigate?.()
    void app.openEpisode(id)
  }

  function onNewNovel() {
    onNavigate?.()
    void app.createNovel()
  }

  function onNewEpisode() {
    onNavigate?.()
    void app.createEpisode()
  }

  // No blocking confirm: delete immediately and offer Undo via a non-blocking toast (AppState).
  async function onDeleteNovel(id: string) {
    if (draft?.id === id) draft = null
    await app.removeNovel(id)
  }

  async function onDeleteEpisode(id: string) {
    await app.removeEpisode(id)
  }

  async function startEdit(id: string) {
    await saveEdit() // another novel's form may still be open
    if (draft === null) draft = { id, ...(await app.getNovelMeta(id)) }
  }

  function cancelEdit() {
    draft = null
    draftFailed = false
  }

  async function saveEdit() {
    if (draft === null) return
    const { id, title, synopsis, foreNote, afterNote } = draft
    draftFailed = !(await app.updateNovelMeta(id, title, synopsis, foreNote, afterNote))
    if (!draftFailed) draft = null
  }

  // ---- Drag-and-drop episode reorder ----
  // dragFromIndex: index of the episode currently being dragged (null when idle)
  // dropTargetIndex: insertion slot (0..episodes.length) where the drop line is shown
  let dragFromIndex = $state<number | null>(null)
  let dropTargetIndex = $state<number | null>(null)

  function handleDragStart(e: DragEvent, index: number): void {
    dragFromIndex = index
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move'
      // Store the source index so accidental cross-novel drops can be ignored.
      e.dataTransfer.setData('text/plain', String(index))
    }
  }

  /** Calculate the insertion slot (before/after the hovered element) from pointer position. */
  function calcSlot(e: DragEvent, index: number): number {
    const el = e.currentTarget as HTMLElement
    const rect = el.getBoundingClientRect()
    return e.clientY < rect.top + rect.height / 2 ? index : index + 1
  }

  function handleEpDragOver(e: DragEvent, index: number): void {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    const slot = calcSlot(e, index)
    // Suppress the indicator when dropping would be a no-op (on itself or adjacent slot).
    if (dragFromIndex !== null && (slot === dragFromIndex || slot === dragFromIndex + 1)) {
      dropTargetIndex = null
      return
    }
    dropTargetIndex = slot
  }

  function handleEpDrop(e: DragEvent, index: number): void {
    e.preventDefault()
    const from = dragFromIndex
    const slot = calcSlot(e, index)
    // Clear drag state immediately so the UI snaps back while the async save runs.
    dragFromIndex = null
    dropTargetIndex = null
    if (from === null) return
    // No-op: dropped on the same position.
    if (slot === from || slot === from + 1) return
    // Convert insertion slot to final element index after splice.
    // When the slot is after the source, removing the source shifts indices by -1.
    const to = slot > from ? slot - 1 : slot
    const nid = app.currentNovelId
    if (nid !== null) void app.reorderEpisode(nid, from, to)
  }

  function handleDragEnd(): void {
    dragFromIndex = null
    dropTargetIndex = null
  }

  /** Clear the drop indicator when the pointer leaves the episode list entirely. */
  function handleListDragLeave(e: DragEvent): void {
    const rel = e.relatedTarget as Node | null
    if (!rel || !(e.currentTarget as HTMLElement).contains(rel)) {
      dropTargetIndex = null
    }
  }
</script>

<aside class="list">
  <div class="head">
    <h2>小説</h2>
    <button class="btn" onclick={onNewNovel}><span aria-hidden="true">＋</span>新規小説</button>
  </div>

  {#if app.novels.length === 0}
    <p class="empty">小説はまだありません</p>
  {:else}
    <ul class="novels">
      {#each app.novels as n (n.id)}
        {@const active = n.id === app.currentNovelId}
        {@const single = n.episodeCount <= 1}
        {@const sample = isSampleNovel(n.id)}
        <li class="novel">
          {#if draft?.id === n.id}
            <form class="edit" onsubmit={(e) => { e.preventDefault(); void saveEdit() }}>
              <label>小説タイトル<input type="text" bind:value={draft.title} /></label>
              <label>あらすじ<textarea rows="3" placeholder="任意" bind:value={draft.synopsis}></textarea></label>
              <label>
                小説のお知らせ<textarea rows="2" placeholder="全話の冒頭に表示（任意）" bind:value={draft.foreNote}></textarea>
              </label>
              <label>
                小説のあとがき<textarea rows="2" placeholder="全話の末尾に表示（任意）" bind:value={draft.afterNote}></textarea>
              </label>
              {#if draftFailed}
                <p class="failed" role="alert">保存できませんでした。もう一度「保存」を押してください。</p>
              {/if}
              <div class="edit-actions">
                <button type="button" class="btn" onclick={cancelEdit}>キャンセル</button>
                <button type="submit" class="btn main">保存</button>
              </div>
            </form>
          {:else}
            <div class="row" class:active>
              <button class="open" aria-current={active ? 'true' : undefined} onclick={() => onOpenNovel(n.id)}>
                <span class="t">{displayTitle(n.title, NOVEL_UNTITLED)}</span>
                <span class="meta">
                  <span class="count">{n.episodeCount}話</span>
                  <span>{sample ? 'はじめての方へ' : formatDate(n.updatedAt)}</span>
                </span>
              </button>
              <div class="acts">
                {#if active && !sample}
                  <button class="icon-btn bare" onclick={onNewEpisode} aria-label="この小説に話を追加" title="話を追加">
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                    </svg>
                  </button>
                {/if}
                <button
                  class="icon-btn bare"
                  onclick={() => startEdit(n.id)}
                  aria-label={`「${displayTitle(n.title, NOVEL_UNTITLED)}」の情報を編集`}
                  title="小説情報を編集"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="M4 20h4L18.5 9.5a2 2 0 0 0-2.83-2.83L5 17.2V20z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
                  </svg>
                </button>
                {#if !sample}
                  <button
                    class="icon-btn bare del"
                    onclick={() => onDeleteNovel(n.id)}
                    aria-label={`「${displayTitle(n.title, NOVEL_UNTITLED)}」を削除`}
                    title="小説を削除"
                  >
                    {@render trash()}
                  </button>
                {/if}
              </div>
            </div>
          {/if}

          {#if active && !single}
            <ul
              class="episodes"
              ondragleave={handleListDragLeave}
              ondragover={(e) => e.preventDefault()}
            >
              {#each app.episodes as e, i (e.id)}
                <li
                  class="row"
                  class:active={e.id === app.currentEpisodeId}
                  class:ep-dragging={dragFromIndex === i}
                  class:drop-above={dropTargetIndex === i}
                  class:drop-below={dropTargetIndex === app.episodes.length && i === app.episodes.length - 1}
                  draggable={true}
                  ondragstart={(ev) => handleDragStart(ev, i)}
                  ondragover={(ev) => handleEpDragOver(ev, i)}
                  ondrop={(ev) => handleEpDrop(ev, i)}
                  ondragend={handleDragEnd}
                  aria-grabbed={dragFromIndex === i ? 'true' : 'false'}
                >
                  <span class="drag-handle" aria-hidden="true" title="ドラッグして並べ替え">
                    <svg viewBox="0 0 8 14" width="8" height="14" fill="currentColor" aria-hidden="true">
                      <circle cx="2" cy="2" r="1.1"/>
                      <circle cx="6" cy="2" r="1.1"/>
                      <circle cx="2" cy="7" r="1.1"/>
                      <circle cx="6" cy="7" r="1.1"/>
                      <circle cx="2" cy="12" r="1.1"/>
                      <circle cx="6" cy="12" r="1.1"/>
                    </svg>
                  </span>
                  <button
                    class="open ep"
                    aria-current={e.id === app.currentEpisodeId ? 'true' : undefined}
                    onclick={() => onOpenEpisode(e.id)}
                  >
                    <span class="num" aria-hidden="true">{i + 1}</span>
                    <span class="t">{displayTitle(e.title)}</span>
                    <span class="meta">{#if !sample}{formatDate(e.updatedAt)}{/if}</span>
                  </button>
                  <div class="acts">
                    <!-- aria-disabled, not disabled: pressing ↑ up to the top must not drop the focus. -->
                    <button
                      class="icon-btn bare"
                      onclick={() => app.moveEpisode(e.id, -1)}
                      aria-disabled={i === 0}
                      aria-label={`話「${displayTitle(e.title)}」を上へ移動`}
                      title="上へ"
                    >
                      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                        <path d="M6 14l6-6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                      </svg>
                    </button>
                    <button
                      class="icon-btn bare"
                      onclick={() => app.moveEpisode(e.id, 1)}
                      aria-disabled={i === app.episodes.length - 1}
                      aria-label={`話「${displayTitle(e.title)}」を下へ移動`}
                      title="下へ"
                    >
                      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                        <path d="M6 10l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                      </svg>
                    </button>
                    {#if !sample}
                      <button
                        class="icon-btn bare del"
                        onclick={() => onDeleteEpisode(e.id)}
                        aria-label={`話「${displayTitle(e.title)}」を削除`}
                        title="話を削除"
                      >
                        {@render trash()}
                      </button>
                    {/if}
                  </div>
                </li>
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</aside>

{#snippet trash()}
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M6 7h12M9 7V5h6v2m-7 0 .7 12.1A1 1 0 0 0 9.7 20h4.6a1 1 0 0 0 1-.9L16 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<style>
  .list {
    min-width: min(18rem, 88vw); /* keeps its shape while the panel folds */
    padding: var(--space-2);
  }

  .head {
    position: sticky; /* 新規小説 stays in reach in a long list */
    top: 0;
    z-index: 1;
    background: var(--surface);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-1) var(--space-1) var(--space-2) var(--space-3);
    margin-bottom: var(--space-2);
    border-bottom: 1px solid var(--line);
  }
  h2 {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--ink-soft);
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .novels {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  /*
   * ---- Rows (小説 and 話) ----
   * The whole row opens it. Titles take the full width; the second line keeps room at its right for
   * the row's actions, which show on the open one, on hover / keyboard focus, and always on touch.
   */
  .row {
    position: relative;
    display: grid;
    border-radius: var(--radius-sm);
    transition: background 0.18s ease;
  }
  .row:active {
    background: var(--surface-sunken);
  }
  .row.active {
    background: var(--accent-wash);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .open {
    grid-area: 1 / 1;
    min-width: 0;
    padding: 0.4rem var(--space-3) 0;
    border: 0;
    background: none;
    text-align: left;
  }
  .t {
    /* Two lines at most, then … */
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
    font-size: 0.95rem;
    font-weight: 500;
    line-height: 1.45;
    color: var(--ink);
  }
  .row.active .t {
    color: var(--accent-strong);
  }
  .meta {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    height: var(--btn-h);
    font-size: 0.8rem;
    font-weight: 400;
    color: var(--ink-muted);
    font-variant-numeric: tabular-nums;
  }
  .count {
    padding: 0.05rem 0.4rem;
    border-radius: var(--radius-pill);
    background: var(--accent-wash);
    color: var(--accent-strong);
    font-weight: 600;
  }
  .row.active .count {
    background: var(--surface);
  }

  .acts {
    grid-area: 1 / 1;
    place-self: end;
    display: flex;
    transition: opacity 0.18s ease;
  }
  .acts button {
    color: var(--ink-muted);
  }
  .acts button[aria-disabled='true'] {
    opacity: 0.3;
  }
  @media (hover: hover) {
    .row:not(.active):hover,
    .row:not(.active):focus-within {
      background: var(--surface-sunken);
    }
    .row:not(.active, :hover, :focus-within) .acts {
      opacity: 0;
    }
    .acts button:not([aria-disabled='true']):hover {
      color: var(--accent-strong);
    }
    .acts .del:hover {
      color: var(--danger);
    }
  }

  /* ---- 話 (under the open novel) ---- */
  .episodes {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    margin: 0.3rem 0 0.4rem var(--space-3);
    padding-left: 0.4rem;
    border-left: 1px solid var(--line);
  }
  .open.ep {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: start;
    column-gap: var(--space-2);
    padding-left: var(--space-2);
  }
  .ep .meta {
    grid-column: 2;
  }
  .ep .t {
    font-weight: 400;
  }
  .num {
    display: grid;
    place-items: center;
    min-width: 1.375rem;
    height: 1.375rem;
    border-radius: var(--radius-pill);
    background: var(--surface-sunken);
    color: var(--ink-muted);
    font-size: 0.75rem;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }
  .row.active .num {
    background: var(--accent);
    color: var(--accent-contrast);
  }

  /* ---- Inline novel editor ---- */
  .edit {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    background: var(--surface-sunken);
    border-radius: var(--radius-sm);
  }
  .edit label {
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--ink-soft);
  }
  .edit input,
  .edit textarea {
    display: block;
    width: 100%;
    min-height: var(--btn-h);
    margin-top: 0.2rem;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface);
    font-size: 1rem;
    font-weight: 400;
    line-height: 1.6;
    color: var(--ink);
  }
  .edit textarea {
    resize: vertical;
  }
  .edit ::placeholder {
    color: var(--ink-muted);
  }
  .edit :is(input, textarea):focus {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
  .edit-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
  .failed {
    font-size: 0.875rem;
    color: var(--danger);
  }

  .empty {
    padding: var(--space-3);
    font-size: 0.95rem;
    color: var(--ink-muted);
  }

  /* ---- Drag-and-drop affordance: drawn on the guide line, taking no room from the title ---- */
  .drag-handle {
    position: absolute;
    top: 0.7rem;
    left: -0.65rem;
    padding: 0.1rem;
    background: var(--surface);
    color: var(--ink-muted);
    opacity: 0;
    cursor: grab;
    transition: opacity 0.18s ease;
  }
  .row:hover .drag-handle {
    opacity: 1;
  }

  /* Dim the episode row being dragged. */
  .row.ep-dragging {
    opacity: 0.35;
  }

  /* Drop indicator: a 2px accent line above (.drop-above) or below (.drop-below). */
  .row.drop-above::before,
  .row.drop-below::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    height: 2px;
    background: var(--accent);
    border-radius: var(--radius-pill);
    pointer-events: none;
    z-index: 1;
  }
  .row.drop-above::before {
    top: -1px;
  }
  .row.drop-below::after {
    bottom: -1px;
  }

  /* Touch devices have no hover, and reorder with the ↑/↓ buttons. */
  @media (hover: none) {
    .drag-handle {
      display: none;
    }
  }
</style>
