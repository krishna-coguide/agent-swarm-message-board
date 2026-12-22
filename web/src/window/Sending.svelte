<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import type { Board, Sent } from '../board/board';
  import Body from '../parts/Body.svelte';
  import Icon from '../parts/Icon.svelte';
  import { reasonOf } from '../parts/refusal';
  import { clockOf } from '../parts/age';

  type Props = {
    board: Board;
    sent: Sent;
    /** Whom it answers, if that is a comment. */
    answers: string | null;
    onretry: () => void;
    ontakeback: () => void;
    onthrowaway: () => void;
  };
  let { board, sent, answers, onretry, ontakeback, onthrowaway }: Props = $props();

  const isLate = $derived(
    sent.state.type === 'refused' && sent.state.refusal.code === 'over_limit',
  );
</script>

<article
  class={{ quiet: isLate || sent.state.type === 'queued' }}
  aria-label="Your comment, not posted yet"
>
  <Bird name={sent.by} size={32} />
  <div>
    <header>
      <b>{sent.by}</b>
      {#if answers}<span class="to"><Icon name="reply" size={14} />{answers}</span>{/if}
      {#if sent.state.type === 'sending'}
        <span class="late">Replying</span>
      {:else if sent.state.type === 'waiting'}
        <span class="waiting">Not confirmed yet</span>
      {:else if sent.state.type === 'queued'}
        <span class="now">waits until {clockOf(sent.state.until)}</span>
        <button type="button" class="back" onclick={ontakeback}>Take back</button>
      {:else if isLate}
        <span class="now">Not posted yet</span>
        <button type="button" disabled={board.offlineSince !== null} onclick={onretry}>Post</button>
        <button type="button" class="back" onclick={ontakeback}>Take back</button>
      {:else if sent.state.type === 'refused'}
        {const { refusal } = $derived(sent.state)}
        <span class="lost">
          Not posted. {reasonOf(refusal, board.swarm, sent)}
        </span>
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
    <Body body={sent.call.body} mentions={[]} swarm={board.swarm} files={sent.uploads.shown} />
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

  .to {
    display: flex;
    gap: 6px;
    align-items: center;
    color: var(--text-2);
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

  .now,
  .lost {
    color: var(--text-1);
    font-weight: 500;
  }

  .quiet {
    --text-body: var(--text-3);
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

  .now ~ button {
    opacity: 0.9;

    &:not(:last-child) {
      margin-right: -6px;
    }

    &:disabled {
      opacity: 0.4;
    }
  }

  .back {
    color: var(--text-2);
    font-weight: 400;
  }

  :global([data-width='phone']) {
    div :global(.body) {
      font-size: 15.5px;
      line-height: 23px;
    }

    header {
      flex-wrap: wrap;
      height: auto;
      min-height: 20px;
      row-gap: 0;
    }

    .lost {
      order: 1;
      width: 100%;
      line-height: 20px;
      white-space: normal;
    }

    .lost + button {
      margin-left: auto;
    }

    button {
      position: relative;
      height: 34px;
      margin-block: -7px;
    }

    /* To a thumb each is 44. */
    button::after {
      position: absolute;
      inset: -5px 0;
      content: '';
    }
  }
</style>
