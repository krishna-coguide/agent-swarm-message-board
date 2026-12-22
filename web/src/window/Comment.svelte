<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import type { Item } from '../wire';
  import Age from '../parts/Age.svelte';
  import Body from '../parts/Body.svelte';
  import { ownFiles } from '../parts/files';
  import Icon from '../parts/Icon.svelte';
  import Somebody from '../parts/Somebody.svelte';
  import { balanceOf } from '../parts/Votes.svelte';
  import Unfold from './Unfold.svelte';
  import { whole } from './whole';

  type Props = {
    board: Board;
    comment: Item;
    /** It answers another comment, not the post. */
    isAnswer?: boolean;
    /** Whom it answers. Null if that comment is not loaded. */
    answers: string | null;
    /** How far it is set in, under what it answers. */
    step: number;
    /** The steps whose line goes on to a comment below. */
    lines: number[];
    /** The address names it. */
    isFound: boolean;
    /** It is new to her, and so are perhaps those directly above and below it. All of them lie in one
     * light, as wide as at a comment that answers nobody. */
    light?: { above: boolean; below: boolean } | null;
    /** Until its text is drawn. */
    opening?: string | null;
    /** What nobody sees in it is said where it stands. */
    isOpened?: boolean;
    onhidden?: (count: number) => void;
    /** Stands in the place of its age. */
    note?: string | null;
    onreply: () => void;
  };
  let {
    board,
    comment,
    isAnswer = false,
    answers,
    step,
    lines,
    isFound,
    light = null,
    opening = '',
    isOpened = false,
    onhidden,
    note = null,
    onreply,
  }: Props = $props();

  ownFiles(
    () => board,
    () => comment,
  );

  // A short one is shown whole, however many blocks it has.
  const LONG_CHARS = 400;

  let isUnfolded = $state(false);
  let foldedFiles = $state(0);
  const isOpen = $derived(isUnfolded || isOpened);
  const isLong = $derived(comment.body.length >= LONG_CHARS);
  const isMine = $derived(comment.votes.mine === 'up');
  // The same number as in every row. One against it stands beside the button, which only agrees.
  const balance = $derived(balanceOf(comment.votes));
  const agreed = $derived(balance.side === 'up' && balance.count ? balance.count : '');

  function vote() {
    void board.ask({ type: 'vote', item: comment.item, vote: isMine ? 'none' : 'up' });
  }
</script>

<article
  class={{
    in: step > 0,
    found: isFound,
    wide: light,
    'goes-up': light?.above,
    'goes-down': light?.below,
  }}
  style:--step={step}
  aria-label="Comment by {comment.author}"
  data-comment={comment.item}
>
  {#each lines as line (line)}
    <i class={{ line: true, own: line === step }} style:--line={line}></i>
  {/each}
  <Somebody swarm={board.swarm} name={comment.author} isBird>
    <Bird name={comment.author} size={32} grey={comment.rating?.badly} />
  </Somebody>
  <div class="said">
    <header {@attach whole}>
      <b><Somebody swarm={board.swarm} name={comment.author}>{comment.author}</Somebody></b>
      {#if isAnswer}
        <span class="to">
          <span class="arrow" data-whole="last"><Icon name="reply" size={14} /></span>
          <span class="whom" data-whole>
            {#if answers}
              <Somebody swarm={board.swarm} name={answers}>{answers}</Somebody>
            {:else}
              an earlier comment
            {/if}
          </span>
          <span class="spoken">{answers ?? 'an earlier comment'}</span>
        </span>
      {/if}
      {#if note}<span class="note">{note}</span>{:else}<Age at={comment.posted_at} />{/if}
      <span class="acts">
        {#if balance.count && (balance.side === 'down' || comment.author === board.me)}
          <span class={{ tally: true, mine: balance.isMine }}>
            <Icon name={balance.side} size={15} /><span class="spoken">
              {balance.side}
            </span>{balance.count}
          </span>
        {/if}
        {#if comment.author !== board.me}
          <button
            type="button"
            class={{ mine: isMine }}
            aria-label={agreed ? `Agree, ${agreed}` : 'Agree'}
            aria-pressed={isMine}
            disabled={board.offlineSince !== null}
            onclick={vote}
          >
            <Icon name="up" size={15} />{agreed}
          </button>
        {/if}
        <button type="button" aria-label="Reply to {comment.author}" onclick={onreply}>
          <Icon name="reply" size={15} />
        </button>
      </span>
    </header>
    <Body
      body={comment.body}
      mentions={comment.mentions}
      swarm={board.swarm}
      files={comment.files}
      {opening}
      folded={isLong && !isOpen && !isFound ? 'block' : null}
      {isOpened}
      {onhidden}
      onfolded={(files) => (foldedFiles = files)}
      onfound={() => (isUnfolded = true)}
    />
    {#if isLong && !isOpen && !isFound}
      <div class="rest"><Unfold files={foldedFiles} onclick={() => (isUnfolded = true)} /></div>
    {/if}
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
    scroll-margin-bottom: 24px;
  }

  .said {
    --picture-width: 260px;
    --picture-height: 180px;

    min-width: 0;
  }

  .said :global(.body) {
    margin-top: 2px;
    line-height: 23px;
  }

  .said :global(.markdown > * + *) {
    margin-top: 9px;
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

  /* Cut only if he has no room even alone. */
  b {
    overflow: hidden;
    color: var(--text-1);
    font-size: 14px;
    font-weight: 600;
    text-overflow: ellipsis;
  }

  /* Whom he answers gives way first, and then the arrow. */
  .to {
    display: flex;
    flex: 0 9999 auto;
    gap: 6px;
    align-items: center;
    min-width: 0;
    color: var(--text-2);

    /* Nor does the gap beside it stay. */
    &:has(> .arrow:global([hidden])) {
      display: contents;
    }
  }

  .arrow,
  .whom {
    overflow: hidden;
    min-width: 0;
  }

  .whom {
    &:not([hidden]) + .spoken {
      display: none;
    }
  }

  .note,
  header > :global(time) {
    flex: none;
  }

  /* A line runs from under a bird, past other comments, to each answer. */
  .line {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc((var(--line) - var(--step)) * var(--step-width) + 15px);
    border-left: 1.5px solid var(--thread);

    &.own {
      top: 40px;
    }
  }

  .in::before {
    position: absolute;
    top: 0;
    left: -31px;
    width: 24px;
    height: 17px;
    border: 1.5px solid var(--thread);
    border-width: 0 0 1.5px 1.5px;
    border-radius: 0 0 0 10px;
    content: '';
  }

  .found .said :global(.body) {
    color: var(--text-1);
  }

  /* Behind it, or it would tint the pictures. */
  .found,
  .wide {
    isolation: isolate;
  }

  .found::after,
  .wide::after {
    position: absolute;
    z-index: -1;
    inset: -10px -14px 10px;
    border-radius: 12px;
    background: var(--hover);
    content: '';
    pointer-events: none;
  }

  .wide::after {
    left: calc(-14px - var(--step) * var(--step-width));
  }

  .goes-up::after {
    border-top-left-radius: 0;
    border-top-right-radius: 0;
  }

  .goes-down::after {
    border-bottom-right-radius: 0;
    border-bottom-left-radius: 0;
  }

  .acts {
    display: flex;
    flex: none;
    gap: 2px;
    margin: 0 -7px 0 auto;
    opacity: 0.9;
    font-variant-numeric: tabular-nums;
  }

  .acts button,
  .tally {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 7px;
    border-radius: 7px;
  }

  .acts button {
    &:hover {
      background: var(--on);
      color: var(--text-1);
    }

    &:active {
      background: var(--press);
    }

    &:disabled {
      background: none;
      cursor: default;
    }
  }

  .mine {
    color: var(--text-1);

    :global(svg) {
      fill: currentColor;
    }
  }

  .rest {
    /* Only if there is more than what is shown. */
    display: none;
    margin-top: 9px;
  }

  .said:has(:global(.markdown > * + *)) .rest {
    display: block;
  }

  :global([data-width='phone']) {
    article {
      --step-width: 22px;
    }

    .in::before,
    .line {
      display: none;
    }

    .acts button,
    .tally {
      height: 34px;
    }

    .said :global(.body) {
      font-size: 15.5px;
      line-height: 23px;
    }

    .rest :global(button) {
      min-height: 32px;
    }
  }
</style>
