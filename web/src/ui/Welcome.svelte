<script lang="ts">
  // First-run greeting, shown once (App owns the `noveditor:onboarded:v1` flag). Calm and
  // dismissible — Esc / outside-click / the はじめる button all close it.
  import Dialog from './Dialog.svelte'
  import { sc, MOD_ICON } from './shortcut'

  let { onClose }: { onClose: () => void } = $props()
</script>

<Dialog title="ノヴェディタへようこそ" head={false} {onClose}>
  {#snippet children(close)}
    <div class="welcome">
      <img class="mark" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="44" height="44" />
      <h2 class="title"><span class="ph">ノヴェディタへ</span><span class="ph">ようこそ</span></h2>
      <p class="lead">
        <span class="ph">小説・ライトノベル・エッセイを</span><span class="ph">書くためのエディタです。</span>
      </p>

      <ul class="tips">
        <li>
          <span class="ico" aria-hidden="true">＋</span>
          <span>
            <span class="ph">「＋ 新規小説」から</span><span class="ph">書きはじめましょう。</span><br />
            <span class="ph">話を足せば</span><span class="ph">連載にもなります。</span>
          </span>
        </li>
        <li>
          <span class="ico" aria-hidden="true">✓</span>
          <span>
            <span class="ph">書いたそばから、</span><span class="ph">この端末の中に</span><span class="ph">自動で保存されます。</span>
          </span>
        </li>
        <li class="for-keys">
          <span class="ico" aria-hidden="true">{MOD_ICON}</span>
          <span>
            <span class="ph"><kbd>{sc('K')}</kbd> で検索と操作、</span><span class="ph"><kbd>?</kbd> でヘルプ、</span><span class="ph"><kbd>☰</kbd> で一覧の開閉。</span>
          </span>
        </li>
        <li class="for-touch">
          <span class="ico" aria-hidden="true">☰</span>
          <span>
            <span class="ph">左上の ☰ で小説の一覧、</span><span class="ph">右上の ? で使い方が開きます。</span>
          </span>
        </li>
      </ul>

      <button class="btn main start" onclick={close}>はじめる</button>
    </div>
  {/snippet}
</Dialog>

<style>
  .welcome {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-3);
    max-width: 26rem;
    margin: 0 auto;
    padding: var(--space-6) var(--space-5);
    text-align: center;
  }
  .mark {
    display: block;
  }
  .title {
    font-family: var(--font-serif);
    font-size: 1.3rem;
    font-weight: 600;
  }
  .lead {
    color: var(--ink-soft);
    line-height: 1.7;
  }

  .tips {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
    text-align: left;
  }
  .tips li {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    font-size: 0.95rem;
    line-height: 1.7;
    color: var(--ink-soft);
  }
  .ico {
    flex-shrink: 0;
    display: grid;
    place-items: center;
    width: 1.6rem;
    height: 1.6rem;
    border-radius: var(--radius-pill);
    background: var(--accent-wash);
    color: var(--accent-strong);
    font-size: 0.85rem;
    font-weight: 600;
  }

  kbd {
    display: inline-block;
    min-width: 1.4rem;
    padding: 0.05rem 0.35rem;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    color: var(--ink);
    font-family: var(--font-sans);
    font-size: 0.8rem;
    font-weight: 600;
    text-align: center;
  }

  .start {
    margin-top: var(--space-4);
    min-width: 9rem;
  }
</style>
