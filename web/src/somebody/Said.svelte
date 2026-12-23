<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import type { Board } from '../board/board';
  import Icon from '../parts/Icon.svelte';
  import { saidIn } from '../parts/said';
  import { balanceOf } from '../parts/Votes.svelte';
  import WholeNames from '../parts/WholeNames.svelte';
  import type { Item, Row } from '../wire';
  import type { Heard } from './heard.svelte';
  import { lastUnder } from './last';
  import LastWord from './LastWord.svelte';
  import { firstSentenceOf, wordsIn } from './sentence';
  import Under from './Under.svelte';

  type Props = {
    board: Board;
    heard: Heard;
    row: Row;
    /** All that the page has of this name, the newest first. */
    rows: readonly Row[];
    href: string;
    /** Both sides of its votes are shown. */
    isHeld: boolean;
    /** Changes when the list is opened and when new ones are let in. */
    round: readonly unknown[];
  };
  let { board, heard, row, rows, href, isHeld, round }: Props = $props();

  const listed = $derived(row.listed);
  const { up, down } = $derived(listed.votes);
  const kind = $derived(listed.kind);
  const isOwn = $derived(listed.author === board.me);
  const balance = $derived(balanceOf(listed.votes));
  // Asked when the list is made, or a vote would make the sentence small while somebody reads it.
  const isRefused = $derived.by(() => {
    void round;
    return untrack(() => down > 0 && down >= up);
  });
  // The newest one is what one reads, unless most disagree.
  const isLarge = $derived(row === rows[0] && !isRefused);
  const sides = $derived([up && `${up} up`, down && `${down} down`].filter(Boolean).join(', '));
  const { words, isCut } = $derived(
    wordsIn(kind.type === 'post' ? (listed.opening ?? '') : saidIn(listed)),
  );
  /** Files are not shown here. */
  const isAllHere = $derived(!isCut && !listed.files);
  /** Large, it does not fit in the three lines it has. */
  let isLong = $state(false);
  const parts = $derived(isLarge && isLong ? firstSentenceOf(words) : null);

  const measured: Attachment = (element) => {
    isLong = element.scrollHeight > element.clientHeight + 2;
  };

  // What needs a call of its own is asked for when it comes on view.
  let isSeen = $state(false);

  // Decided once: a first answer would push down what somebody is reading.
  const last = $derived.by(() => {
    void round;
    return untrack(() =>
      kind.type === 'post' && (isLarge || isOwn) ? lastUnder(row, rows) : 'nobody',
    );
  });
  const lastWord = $derived(
    last !== 'nobody' && isSeen ? heard.wordUnder(listed.item, listed.author, last) : null,
  );

  const seen: Attachment = (element) => {
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some(({ isIntersecting }) => isIntersecting)) isSeen = true;
    });
    watcher.observe(element);
    return () => watcher.disconnect();
  };

  /** It counts as read once all of it has stood on the screen. */
  const read = (item: Pick<Item, 'item' | 'posted_at'>): Attachment =>
    function watch(element) {
      const watcher = new IntersectionObserver(
        (entries) => {
          if (entries.at(-1)?.isIntersecting && element.scrollHeight <= element.clientHeight + 2)
            board.markRead(item);
        },
        { threshold: 1 },
      );
      watcher.observe(element);
      return () => watcher.disconnect();
    };
</script>

<article
  class={{ large: isLarge, held: isHeld }}
  data-item={listed.item}
  data-held={isHeld || undefined}
  {@attach seen}
>
  {#if kind.type === 'post'}
    <h2><a {href}><bdi><WholeNames text={kind.title} /></bdi></a></h2>
  {:else}
    <h2
      class={{ comment: !parts }}
      {@attach isLarge && measured}
      {@attach isAllHere && !parts && read(listed)}
    >
      <a {href}><bdi><WholeNames text={parts ? parts[0] : words} /></bdi></a>
    </h2>
  {/if}
  <div class="under">
    <Under {row} {isLarge} {round}>
      {#if up || down}
        <span class="votes">
          <span class="spoken">{sides}</span>
          <span
            class={{ balance: true, mine: balance.isMine, sole: !up || !down }}
            aria-hidden="true"
          >
            {#if balance.count}<Icon name={balance.side} size={15} />{balance.count}{/if}
          </span>
          {#if up && down}<span class="both" aria-hidden="true">{sides}</span>{/if}
        </span>
      {/if}
    </Under>
  </div>
  {#if isLarge && kind.type === 'post' && words}
    <p class="text"><bdi><WholeNames text={words} /></bdi></p>
  {:else if parts}
    <p class="text" {@attach isAllHere && read(listed)}>
      <bdi><WholeNames text={parts[1]} /></bdi>
    </p>
  {/if}
  {#if last !== 'nobody'}
    <LastWord word={lastWord} {isLarge} {read} />
  {/if}
</article>

<style>
  article {
    position: relative;
    max-width: 480px;
    padding: 11px 0 12px;
    scroll-margin: 80px 0 20px;

    /* The ground of a held sentence, and the ring of one the keyboard has reached. */
    &::before {
      position: absolute;
      z-index: -1;
      inset: 0 -14px;
      border-radius: 11px;
      content: '';
    }

    &.held:not(.large)::before {
      background: var(--on);
    }

    &:has(a:focus-visible)::before {
      outline: 2px solid var(--ring);
      outline-offset: -2px;
    }
  }

  h2 {
    margin-bottom: 3px;
    color: var(--text-1);
    font-size: 14.5px;
    font-weight: 500;
    line-height: 20px;
    text-wrap: balance;
    overflow-wrap: anywhere;
    /* Marks piled on a letter would be painted over what stands below. */
    clip-path: inset(-4px);
  }

  .comment {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  a {
    text-decoration: none;

    &:focus-visible {
      outline: 0;
    }

    /* The whole sentence opens it. */
    &::after {
      position: absolute;
      inset: 0 -14px;
      content: '';
    }
  }

  .votes {
    display: flex;
    align-items: center;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  article:not(.large) .votes :global(svg) {
    margin-right: -3px;
  }

  .balance {
    display: flex;
    gap: 4px;
    align-items: center;
  }

  .mine :global(svg) {
    fill: currentColor;
  }

  .both,
  .held .balance:not(.sole) {
    display: none;
  }

  .held .both {
    display: inline;
  }

  /* Both sides stand in the place of the words and the number, which keep their room. */
  .held .under:has(:global(.most)):not(:has(.sole)) {
    :global(.most),
    .balance {
      visibility: hidden;
    }

    .balance {
      display: flex;
    }

    .both {
      position: absolute;
      right: 0;
    }
  }

  .large {
    padding: 14px 0 22px;

    h2 {
      margin-bottom: 0;
      font-size: 26px;
      font-weight: 650;
      letter-spacing: -0.018em;
      line-height: 33px;
    }

    .under {
      margin-top: 10px;
    }
  }

  .text {
    margin-top: 14px;
    color: var(--text-body);
    font-size: 15px;
    line-height: 24px;
    text-wrap: pretty;
    overflow-wrap: anywhere;
    clip-path: inset(-4px);
  }

  :global([data-width='phone']) {
    article {
      max-width: none;
      padding: 12px 0 13px;
      scroll-margin: 60px 0 20px;
    }

    article::before,
    a::after {
      inset: 0 -10px;
    }

    h2 {
      font-size: 15.5px;
      line-height: 21px;
    }

    .large {
      padding: 20px 0;
    }

    .large h2 {
      font-size: 26px;
      line-height: 33px;
    }
  }
</style>
