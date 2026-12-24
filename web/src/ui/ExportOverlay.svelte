<script lang="ts">
  import type { AppState } from '../state/appState.svelte'
  import { EXPORT_TARGETS, exportTarget, type ExportTargetId } from '../export/profiles'
  import { buildEpisodeExport } from '../export/buildExport'
  import Dialog from './Dialog.svelte'
  import { sc } from './shortcut'

  let { app, onClose }: { app: AppState; onClose: () => void } = $props()

  let targetId = $state<ExportTargetId>('kakuyomu')
  const target = $derived(exportTarget(targetId))

  // The whole conversion is pure; recomputed whenever the target or the episode text changes.
  const result = $derived(
    buildEpisodeExport(target, {
      novelForeNote: app.novelForeNote,
      episodeForeNote: app.foreNote,
      body: app.body,
      episodeAfterNote: app.afterNote,
      novelAfterNote: app.novelAfterNote,
    }),
  )

  type Key = keyof typeof result

  // The converted texts, by section — selected as a fallback when the clipboard is unavailable.
  const outs = $state<Partial<Record<Key, HTMLTextAreaElement>>>({})

  // Outcome of the last copy: success swaps the button label for a moment, failure stays explained.
  let copied = $state<Key | null>(null)
  let failed = $state<Key | null>(null)
  let copyTimer: ReturnType<typeof setTimeout> | undefined
  $effect(() => () => clearTimeout(copyTimer))

  async function copy(key: Key) {
    clearTimeout(copyTimer)
    copied = failed = null
    try {
      await navigator.clipboard.writeText(result[key])
      copied = key
      copyTimer = setTimeout(() => (copied = null), 1800)
    } catch {
      failed = key
      outs[key]?.focus()
      outs[key]?.select()
    }
  }

  function download() {
    const name = `${app.title.trim() || '無題'}.txt`
    const blob = new Blob([result.body], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }
</script>

{#snippet section(key: Key, label: string, rows: number)}
  <section class="sect">
    <div class="bhead">
      <h3>{label}</h3>
      <div class="actions">
        <button class="btn copy" class:done={copied === key} onclick={() => copy(key)}>
          {copied === key ? 'コピーしました' : 'コピー'}
        </button>
        {#if key === 'body'}
          <button class="btn" onclick={download}>.txt を保存</button>
        {/if}
      </div>
    </div>
    {#if failed === key}
      <p class="hint" role="alert">
        コピーできませんでした。選んである文を、長押し<span class="for-keys">か {sc('C')} </span>でコピーしてください。
      </p>
    {/if}
    <textarea class="out" aria-label={`${label}の書き出し`} bind:this={outs[key]} readonly {rows} value={result[key]}
    ></textarea>
  </section>
{/snippet}

<Dialog title="エクスポート" {onClose}>
  <section class="sect">
    <div class="seg" role="group" aria-label="投稿サイト">
      {#each EXPORT_TARGETS as t (t.id)}
        <button aria-pressed={targetId === t.id} onclick={() => (targetId = t.id)}>{t.label}</button>
      {/each}
    </div>
    <p class="hint">
      {target.hint}
      {#if !target.hasNoteFields && (result.foreNote || result.afterNote)}
        <br /><span class="ph">前書きと後書きの欄はないので、</span><span class="ph">本文の前と後ろに足してください。</span>
      {/if}
    </p>
  </section>

  {#if result.foreNote}{@render section('foreNote', '前書き（お知らせ）', 3)}{/if}
  {@render section('body', '本文', 9)}
  {#if result.afterNote}{@render section('afterNote', '後書き（あとがき）', 3)}{/if}
</Dialog>

<style>
  .sect {
    padding: var(--space-4) var(--pad);
  }
  .sect + .sect {
    border-top: 1px solid var(--line);
  }

  .hint {
    margin-top: var(--space-2);
    font-size: 0.85rem;
    line-height: 1.6;
    color: var(--ink-muted);
  }
  .hint[role='alert'] {
    color: var(--danger);
  }

  .bhead {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-1) var(--space-3);
  }
  h3 {
    font-size: 0.95rem;
    font-weight: 600;
  }
  .actions {
    display: flex;
    gap: var(--space-2);
    margin-left: auto;
  }
  .copy {
    min-width: 8.2rem; /* wide enough for コピーしました, so the row doesn't shift */
  }
  .copy.done {
    border-color: var(--ok);
    background: var(--surface);
    color: var(--ok);
  }

  .out {
    display: block;
    width: 100%;
    margin-top: var(--space-2);
    padding: var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    color: var(--ink);
    font-family: ui-monospace, 'SF Mono', 'Cascadia Mono', Menlo, Consolas, monospace;
    font-size: 0.9rem;
    line-height: 1.7;
    resize: vertical;
  }
</style>
