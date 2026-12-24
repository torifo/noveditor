<script lang="ts">
  import Dialog from './Dialog.svelte'
  import { inApp, sc } from './shortcut'

  let { onClose }: { onClose: () => void } = $props()

  const shortcuts: { key: string; desc: string }[] = [
    { key: sc('K'), desc: '検索と操作の一覧' },
    { key: '?', desc: 'このヘルプ' },
    { key: sc('S'), desc: '保存' },
    ...(inApp
      ? [
          { key: sc('N'), desc: '話を追加' },
          { key: sc('N', 'shift'), desc: '小説を追加' },
        ]
      : []),
    { key: sc('B'), desc: '小説一覧の表示／非表示' },
    { key: sc('E'), desc: 'この話をエクスポート' },
    { key: sc('\\'), desc: '集中モード' },
    { key: sc('↑', 'alt'), desc: '前の話へ' },
    { key: sc('↓', 'alt'), desc: '次の話へ' },
    { key: 'Esc', desc: '閉じる／集中モードを終了' },
  ]
</script>

<Dialog title="ヘルプ" openedBy={(e) => e.key === '?'} {onClose}>
  <section class="sect">
    <h3 class="shead">使い方</h3>
    <ul class="steps">
      <li>小説の一覧は、左上の ☰ で開け閉めします。一覧の ＋ で話を足せます。</li>
      <li>書いた文は自動で保存されます。削除しても、すぐなら画面の下の「元に戻す」で戻せます。</li>
      <li>
        原稿は、この端末のブラウザの中だけに保存されます。閲覧データを消すと原稿も消えるので、大事な話はエクスポートで控えを取ってください。
      </li>
      <li>
        右上の虫めがね<span class="for-keys">か {sc('K')} </span>で、本文や題名をさがしたり、いろいろな操作を呼び出したりできます。
      </li>
    </ul>
  </section>

  <section class="sect">
    <h3 class="shead">ルビと圏点</h3>
    <dl class="notations">
      <div class="nrow">
        <dt><code>｜漢字《かんじ》</code></dt>
        <dd>ふりがな（ルビ）</dd>
      </div>
      <div class="nrow">
        <dt><code>《《強調》》</code></dt>
        <dd>圏点（傍点）</dd>
      </div>
    </dl>
    <p class="note">「プレビュー」に切り替えると、付いた形で見られます。</p>
  </section>

  <section class="sect">
    <h3 class="shead">キーボードの操作</h3>
    <dl class="keys">
      {#each shortcuts as s (s.desc)}
        <div class="krow">
          <dt><kbd>{s.key}</kbd></dt>
          <dd>{s.desc}</dd>
        </div>
      {/each}
    </dl>
  </section>
</Dialog>

<style>
  .sect {
    padding: var(--space-5) var(--pad);
  }
  .sect + .sect {
    border-top: 1px solid var(--line);
  }

  .shead {
    margin-bottom: var(--space-3);
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--ink);
  }

  .keys,
  .notations {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
  }
  .krow {
    display: grid;
    grid-template-columns: 6.5rem 1fr;
    align-items: baseline;
    gap: var(--space-3);
  }
  dt,
  dd {
    margin: 0;
  }
  dd {
    font-size: 0.95rem;
    color: var(--ink-soft);
  }
  .nrow {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-1) var(--space-3);
  }

  kbd,
  code {
    display: inline-block;
    min-width: 1.5rem;
    padding: 0.12rem 0.4rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    color: var(--ink);
    font-size: 0.85rem;
    line-height: 1.5;
  }
  kbd {
    font-family: var(--font-sans);
    font-weight: 600;
    text-align: center;
  }
  code {
    font-family: ui-monospace, 'SF Mono', 'Cascadia Mono', Menlo, Consolas, monospace;
  }

  .note {
    margin-top: var(--space-3);
    font-size: 0.85rem;
    line-height: 1.6;
    color: var(--ink-muted);
  }

  .steps {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding-left: 1.25rem;
  }
  .steps li {
    font-size: 0.95rem;
    line-height: 1.7;
    color: var(--ink-soft);
  }
  .steps li::marker {
    color: var(--ink-muted);
  }
</style>
