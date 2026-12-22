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

  const GAP_PX = 8;
  let width = $state(0);
  let whoWidth = $state(0);
  let lostWidth = $state(0);
  let waysWidth = $state(0);
  // What became of it has a line of its own if not all has room in one. What can be done stays beside
  // the name, or comes after that line.
  const isLong = $derived(whoWidth + GAP_PX + lostWidth + GAP_PX + waysWidth > width);
  const isBelow = $derived(whoWidth + GAP_PX + waysWidth > width);
</script>

<article style:--step={step} aria-label="Your comment, not posted yet">
  <Branch {step} {lines} />
  <Bird name={sent.by} size={32} />
  <div class="said">
    <header
      class={{
        long: isLong || (sent.state.type === 'refused' && sent.state.refusal.code === 'over_limit'),
        below: isBelow,
      }}
      bind:clientWidth={width}
    >
      <span class="who" bind:offsetWidth={whoWidth}>
        <b>{sent.by}</b>
        {#if answers}<span class="to"><Icon name="reply" size={14} />{answers}</span>{/if}
      </span>
      {#if sent.state.type === 'sending'}
        <span class="late">Replying</span>
      {:else if sent.state.type === 'waiting'}
        <span class="waiting">Not confirmed yet</span>
      {:else if sent.state.type === 'refused'}
        {const { refusal } = $derived(sent.state)}
        <span class="lost">
          <span bind:offsetWidth={lostWidth}>
            Not posted. {reasonOf(refusal, board.swarm, sent)}
          </span>
        </span>
        <span class="ways" bind:offsetWidth={waysWidth}>
          {#if refusal.code === 'over_limit'}
            <button type="button" disabled={board.offlineSince !== null} onclick={onretry}>
              Retry
            </button>
          {/if}
          <button type="button" onclick={ontakeback}>Change it</button>
          <button type="button" onclick={onthrowaway}>Throw it away</button>
        </span>
      {:else if sent.by !== board.me}
        <span class="lost">Not confirmed as {sent.by}</span>
      {:else}
        <span class="lost">
          <span bind:offsetWidth={lostWidth}>Not confirmed. Retrying is safe</span>
        </span>
        <span class="ways" bind:offsetWidth={waysWidth}>
          <button type="button" disabled={board.offlineSince !== null} onclick={onretry}>
            Retry
          </button>
        </span>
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

    /* As wide as its words, also on a line of its own. */
    > span {
      display: inline-block;
    }
  }

  .who,
  .ways {
    display: flex;
    flex: none;
    gap: 8px;
    align-items: center;
  }

  .ways {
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

  /* On the phone and in a narrow window always. */
  .long,
  :global(:is([data-width='phone'], [data-width='narrow'])) header {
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

    &.below .ways {
      flex-wrap: wrap;
      order: 2;
      /* The words stand at the edges of the text, not the ground behind them. */
      max-width: calc(100% + 7px);
      margin-left: -7px;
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
  }
</style>
