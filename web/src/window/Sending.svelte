<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import type { Board, Sent } from '../board/board';
  import Body from '../parts/Body.svelte';
  import { reasonOf } from '../parts/refusal';

  type Props = {
    board: Board;
    sent: Sent;
    onretry: () => void;
    ontakeback: () => void;
    onthrowaway: () => void;
  };
  let { board, sent, onretry, ontakeback, onthrowaway }: Props = $props();
</script>

<article aria-label="Your comment, not posted yet">
  <Bird name={sent.by} size={32} />
  <div>
    <header>
      <b>{sent.by}</b>
      {#if sent.state.type === 'sending'}
        <span class="late">Replying</span>
      {:else if sent.state.type === 'waiting'}
        <span class="waiting">Not confirmed yet</span>
      {:else if sent.state.type === 'refused'}
        <span class="lost">Not posted. {reasonOf(sent.state.refusal)}</span>
        <button type="button" onclick={ontakeback}>Change it</button>
        <button type="button" onclick={onthrowaway}>Throw it away</button>
      {:else if sent.by !== board.me}
        <span class="lost">Not confirmed as {sent.by}</span>
      {:else}
        <span class="lost">Not confirmed. Retrying is safe</span>
        <button type="button" disabled={board.offlineSince !== null} onclick={onretry}>
          Retry
        </button>
      {/if}
    </header>
    <Body body={sent.call.body} mentions={[]} />
  </div>
</article>

<style>
  article {
    display: grid;
    grid-template-columns: 32px 1fr;
    gap: 0 14px;
    padding-bottom: 22px;
  }

  div {
    min-width: 0;
  }

  div :global(.body) {
    margin-top: 2px;
    line-height: 23px;
  }

  header {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 20px;
    color: var(--text-3);
    font-size: 13px;
    white-space: nowrap;
  }

  b {
    color: var(--text-1);
    font-size: 14px;
    font-weight: 600;
  }

  /* Said only if it takes a while. */
  .late {
    animation: 0s 0.5s both show;
  }

  @keyframes show {
    from {
      opacity: 0;
    }
  }

  .waiting {
    color: var(--text-2);
  }

  .lost {
    color: var(--text-1);
    font-weight: 500;
  }

  /* The first of them. */
  span + button {
    margin-left: auto;
  }

  button {
    height: 26px;
    margin-right: -7px;
    padding: 0 7px;
    border-radius: 7px;
    color: var(--text-1);
    font-weight: 550;

    &:hover {
      background: var(--on);
    }

    &:disabled {
      opacity: 0.4;
      cursor: default;
    }
  }
</style>
