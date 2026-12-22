<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import type { Board, Sent } from '../board/board';
  import Body from '../parts/Body.svelte';
  import Icon from '../parts/Icon.svelte';
  import { reasonOf } from '../parts/refusal';
  import { clockOf } from '../parts/age';
  import { whole } from './whole';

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

  /** Anew with each state: what had no room beside two buttons has it beside one. */
  const fitting: Attachment = (head) => {
    void sent.state.type;
    return whole(head);
  };
</script>

<article
  class={{ quiet: isLate || sent.state.type === 'queued' }}
  aria-label="Your comment, not posted yet"
>
  <Bird name={sent.by} size={32} />
  <div>
    <header {@attach fitting}>
      <b>{sent.by}</b>
      {#if answers}
        <span class="to">
          <span class="arrow" data-whole="last"><Icon name="reply" size={14} /></span>
          <span class="whom" data-whole>{answers}</span>
          <span class="spoken">{answers}</span>
        </span>
      {/if}
      {#if sent.state.type === 'sending'}
        <span class="late">Replying</span>
      {:else if sent.state.type === 'waiting'}
        <span class="waiting">Not confirmed yet</span>
      {:else if sent.state.type === 'queued'}
        <span class="now">Waits until {clockOf(sent.state.until)}</span>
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
        <span class="lost">Not confirmed. Retrying is safe.</span>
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
    container-type: inline-size;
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

  /* As in Comment.svelte: whom she answers gives way first, then the arrow, and then her name is cut.
   * What has become of it stands whole. */
  b {
    overflow: hidden;
    color: var(--text-1);
    font-size: 14px;
    font-weight: 600;
    text-overflow: ellipsis;
  }

  .to {
    display: flex;
    flex: 0 9999 auto;
    gap: 6px;
    align-items: center;
    min-width: 0;
    color: var(--text-2);

    &:has(> .arrow:global([hidden])) {
      display: contents;
    }
  }

  .arrow,
  .whom {
    overflow: hidden;
    min-width: 0;
  }

  .whom:not([hidden]) + .spoken {
    display: none;
  }

  header > :not(b, .to) {
    flex: none;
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

  /* A sentence of its own, not one about whom she answers. */
  .to + span:not(.lost) {
    margin-left: 4px;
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

  /* Why it is not there has no room beside the buttons, and stands below them. */
  @container (max-width: 640px) {
    header:has(.lost) {
      flex-wrap: wrap;
      height: auto;
      min-height: 20px;
      row-gap: 0;

      b {
        max-width: calc(100% - 60px);
      }

      &:has(button ~ button) b {
        max-width: calc(100% - 190px);
      }

      /* It takes what is left, and never a line of its own. */
      .to {
        flex: 1 1 0;
      }
    }

    .lost {
      order: 1;
      width: 100%;
      line-height: 20px;
      text-wrap: balance;
      white-space: normal;
    }
  }

  :global([data-width='phone']) {
    div :global(.body) {
      font-size: 15.5px;
      line-height: 23px;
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
