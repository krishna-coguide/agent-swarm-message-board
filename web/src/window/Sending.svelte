<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import type { Board, Sent } from '../board/board';
  import { setUnsentOwner } from '../files/shown';
  import Body from '../parts/Body.svelte';
  import Icon from '../parts/Icon.svelte';
  import { reasonOf } from '../parts/refusal';
  import Branch from './Branch.svelte';

  type Props = {
    board: Board;
    sent: Sent;
    /** Whom it answers, if that is a comment. */
    answers: string | null;
    /** Both as they will be once it is stored. */
    step: number;
    lines: number[];
    onretry: () => void;
    ontakeback: () => void;
    onthrowaway: () => void;
  };
  let { board, sent, answers, step, lines, onretry, ontakeback, onthrowaway }: Props = $props();

  setUnsentOwner(() => sent.uploads);
</script>

<article style:--step={step} aria-label="Your comment, not posted yet">
  <Branch {step} {lines} />
  <Bird name={sent.by} size={32} />
  <div class="said">
    <header
      class={{ long: sent.state.type === 'refused' && sent.state.refusal.code === 'over_limit' }}
    >
      <b>{sent.by}</b>
      {#if answers}<span class="to"><Icon name="reply" size={14} />{answers}</span>{/if}
      {#if sent.state.type === 'sending'}
        <span class="late">Replying</span>
      {:else if sent.state.type === 'waiting'}
        <span class="waiting">Not confirmed yet</span>
      {:else if sent.state.type === 'refused'}
        {const { refusal } = $derived(sent.state)}
        <span class="lost">
          Not posted. {reasonOf(refusal, board.swarm, sent)}
        </span>
        {#if refusal.code === 'over_limit'}
          <button type="button" disabled={board.offlineSince !== null} onclick={onretry}>
            Retry
          </button>
        {/if}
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
    --step-width: 46px;

    position: relative;
    display: grid;
    grid-template-columns: 32px 1fr;
    gap: 0 14px;
    margin-left: calc(var(--step) * var(--step-width));
    padding-bottom: 22px;
  }

  div {
    --picture-width: 260px;
    --picture-height: 180px;

    min-width: 0;
  }

  .said :global(.markdown > * + *) {
    margin-top: 9px;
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

  /* What became of it has a line of its own, and what can be done stays beside the name. On the phone
   * always. */
  .long {
    flex-wrap: wrap;
    height: auto;
    min-height: 20px;
    row-gap: 0;

    .lost {
      order: 1;
      width: 100%;
      line-height: 20px;
      white-space: normal;
    }
  }

  :global([data-width='phone']) {
    article {
      --step-width: 22px;
    }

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
  }
</style>
