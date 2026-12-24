<script lang="ts">
  import { pwaUpdate } from '../state/pwaUpdate.svelte'
</script>

{#if pwaUpdate.needRefresh}
  <!-- role="status" announces without stealing focus. -->
  <div class="toast" role="status">
    <p>新しいバージョンがあります</p>
    <button class="act" onclick={() => pwaUpdate.update()}>更新</button>
    <button class="icon-btn bare" aria-label="通知を閉じる" onclick={() => pwaUpdate.dismiss()}>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </button>
  </div>
{/if}
