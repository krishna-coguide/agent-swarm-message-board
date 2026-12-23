<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import type { Board, Sent } from '../board/board';
  import { setUnsentOwner } from '../files/shown';
  import Body from '../parts/Body.svelte';
  import { hasWaited } from '../parts/busy';
  import { notAtOnce } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import { reasonOf } from '../parts/refusal';
  import { clockOf } from '../parts/age';
  import Branch from './Branch.svelte';
  import { isShort } from './drawn';
  import { whole, widthOf } from './whole';

  type Props = {
    board: Board;
    sent: Sent;
    /** Whom it answers, if that is a comment. */
    answers: string | null;
    /** Both as they will be once it is stored. */
    step: number;
    lines: number[];
    /** Sent or tried again from here. */
    isJustSent: boolean;
    onretry: () => void;
    ontakeback: () => void;
    onthrowaway: () => void;
  };
  let { board, sent, answers, step, lines, isJustSent, onretry, ontakeback, onthrowaway }: Props =
    $props();

  setUnsentOwner(() => sent.uploads);

  const isLate = $derived(hasWaited(sent.state));

  // One line, if there is room for her whole name, what became of it and what can be done. Otherwise
  // what became of it stands below the name. What can be done stays beside the name, or comes last if
  // it has no room there either. Whom she answers gives way to a word or two, but a whole sentence
  // can as well stand alone.
  const GAPS_PX = 8 + 4 + 8;
  const ARROW_PX = 8 + 14 + 6;
  let width = $state(0);
  let nameWidth = $state(0);
  let answersWidth = $state(0);
  let stateWidth = $state(0);
  let waysWidth = $state(0);
  const isSentence = $derived(
    sent.state.type === 'unconfirmed' || (sent.state.type === 'refused' && !isLate),
  );
  const besides = $derived(nameWidth + waysWidth + GAPS_PX);
  const isLong = $derived(besides + (isSentence ? answersWidth : 0) + stateWidth > width);
  const isBelow = $derived(besides > width);

  const measuring: Attachment<HTMLElement> = (who) => {
    void answers;
    const measure = () => {
      const [name, whom] = who.querySelectorAll<HTMLElement>('b, .whom');
      nameWidth = name ? widthOf(name) : 0;
      if (!whom) return void (answersWidth = 0);
      const { hidden } = whom;
      whom.hidden = false;
      answersWidth = ARROW_PX + widthOf(whom);
      whom.hidden = hidden;
    };
    measure();
    // The row can stand there before its typeface, as after loading anew.
    void document.fonts.ready.then(measure);
  };
  const fitting: Attachment = (head) => {
    void [isLong, isBelow];
    return whole(head);
  };
</script>

<article
  class={{
    sent: isJustSent && isShort(sent.call.body),
    quiet: isLate || sent.state.type === 'queued',
  }}
  style:--step={step}
  aria-label="Your comment, not posted yet"
>
  <Branch {step} {lines} />
  <Bird name={sent.by} size={32} />
  <div class="said">
    <header class={{ long: isLong, below: isBelow }} bind:clientWidth={width} {@attach fitting}>
      <span class="who" {@attach measuring}>
        <b>{sent.by}</b>
        {#if answers}
          <span class="to">
            <span class="arrow" data-whole="last"><Icon name="reply" size={14} /></span>
            <span class="whom" data-whole>{answers}</span>
            <span class="spoken">{answers}</span>
          </span>
        {/if}
      </span>
      <span class="state {sent.state.type}">
        <span bind:offsetWidth={stateWidth}>
          {#if sent.state.type === 'sending'}
            Replying
          {:else if sent.state.type === 'waiting'}
            Not confirmed yet
          {:else if sent.state.type === 'queued'}
            Waits until {clockOf(sent.state.until)}
          {:else if isLate}
            Not posted yet
          {:else if sent.state.type === 'refused'}
            Not posted. {reasonOf(sent.state.refusal, board.swarm, sent)}
          {:else if sent.by !== board.me}
            Not confirmed as {sent.by}
          {:else}
            Not confirmed. Retrying is safe.
          {/if}
        </span>
      </span>
      <span class="ways" bind:offsetWidth={waysWidth}>
        {#if isLate}
          <button type="button" disabled={board.offlineSince !== null} onclick={onretry}>
            Post
          </button>
        {/if}
        {#if isLate || sent.state.type === 'queued'}
          <button type="button" class="back" onclick={ontakeback}>Take back</button>
        {:else if sent.state.type === 'refused'}
          <button type="button" onclick={ontakeback}>Change it</button>
          <button type="button" {@attach notAtOnce} onclick={onthrowaway}>Throw it away</button>
        {:else if sent.state.type === 'unconfirmed' && sent.by === board.me}
          <button type="button" disabled={board.offlineSince !== null} onclick={onretry}>
            Retry
          </button>
        {/if}
      </span>
    </header>
    <Body
      body={sent.call.body}
      mentions={[]}
      swarm={board.swarm}
      files={sent.uploads.shown}
      opening={sent.call.body}
      isUnsettled
    />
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

  /* The line is there before its text, or all above it would jump. */
  .said :global(.markdown:empty) {
    min-height: 1lh;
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

  /* As in Comment.svelte: whom she answers gives way first, then the arrow. Her name is cut only if it
   * is longer than the whole line. */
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

  .who {
    display: flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
  }

  .state,
  .ways {
    flex: none;
  }

  .state {
    color: var(--text-1);
    font-weight: 500;

    /* As wide as its words, also on a line of its own. */
    > span {
      display: inline-block;
    }
  }

  /* A sentence of its own, not one about whom she answers. */
  .who:has(.to) + .state {
    margin-left: 4px;
  }

  .waiting {
    color: var(--text-2);
    font-weight: 400;
  }

  /* Said only if it takes a while. */
  .sending {
    color: var(--text-3);
    font-weight: 400;
    animation: 0s 0.5s both show;
  }

  @keyframes show {
    from {
      opacity: 0;
    }
  }

  .quiet {
    --text-body: var(--text-3);
  }

  .ways {
    display: flex;
    gap: 8px;
    margin-left: auto;
  }

  button {
    height: 26px;
    margin: -3px -7px -3px 0;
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

  .quiet button {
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

  /* It is there for a moment, and for that no line comes and goes. */
  .long .sending {
    position: absolute;
    visibility: hidden;
  }

  .long:not(:has(.sending)) {
    flex-wrap: wrap;
    height: auto;
    row-gap: 0;

    .who {
      flex: 1 1 0;
      height: 20px;
    }

    .state {
      order: 1;
      width: 100%;
      margin-left: 0;
      line-height: 18px;
      text-wrap: balance;
      white-space: normal;
    }
  }

  .below .ways:has(button) {
    order: 2;
    /* The words stand at the edges of the text, not the ground behind them. */
    margin: 3px 0 3px -7px;
  }

  :global([data-width='phone']) {
    article {
      --step-width: 22px;
    }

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
