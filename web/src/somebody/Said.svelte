<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import type { Board } from '../board/board';
  import Bird from '../bird/Bird.svelte';
  import Age from '../parts/Age.svelte';
  import Icon from '../parts/Icon.svelte';
  import { balanceOf } from '../parts/Votes.svelte';
  import type { Item, Row } from '../wire';
  import type { Heard } from './heard.svelte';
  import { lastUnder } from './last';
  import LastWord from './LastWord.svelte';
  import { firstSentenceOf, wordsIn } from './sentence';

  type Props = {
    board: Board;
    heard: Heard;
    row: Row;
    /** All that the page has of this name, the newest first. */
    rows: readonly Row[];
    href: string;
    /** Both sides of its votes are shown. */
    isHeld: boolean;
    /** When the page was opened, in Unix seconds. */
    openedAt: number;
    vote: (row: Row, side: 'up' | 'down') => void;
  };
  let { board, heard, row, rows, href, isHeld, openedAt, vote }: Props = $props();

  const listed = $derived(row.listed);
  const { up, down } = $derived(listed.votes);
  const kind = $derived(listed.kind);
  const isOwn = $derived(listed.author === board.me);
  const balance = $derived(balanceOf(listed.votes));
  // The newest one is what one reads, unless most disagree.
  const isLarge = $derived(row === rows[0] && !(down && down >= up));
  const sides = $derived([up && `${up} up`, down && `${down} down`].filter(Boolean).join(', '));
  const { words, isCut } = $derived(wordsIn(listed.opening ?? ''));
  /** Large, it does not fit in the three lines it has. */
  let isLong = $state(false);
  const parts = $derived(isLarge && isLong ? firstSentenceOf(words) : null);

  const measured: Attachment = (element) => {
    isLong = element.scrollHeight > element.clientHeight + 2;
  };

  // What needs a call of its own is asked for when it comes on view.
  let isSeen = $state(false);

  /** Whom a comment answers, if it is not the post. */
  const answered = $derived.by(() => {
    if (kind.type !== 'comment' || kind.to === kind.on) return null;
    const { to } = kind;
    const known = rows.find((row) => row.listed.item === to) ?? board.row(to);
    return known?.listed.author ?? (isSeen ? heard.authorOf(to) : null);
  });

  const last = $derived(
    kind.type === 'post' && (isLarge || isOwn) ? lastUnder(row, rows) : 'nobody',
  );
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
        ([entry]) => {
          if (entry?.isIntersecting && element.scrollHeight <= element.clientHeight + 2)
            board.markRead(item);
        },
        { threshold: 1 },
      );
      watcher.observe(element);
      return () => watcher.disconnect();
    };
</script>

<article class={{ large: isLarge, held: isHeld }} data-item={listed.item} {@attach seen}>
  {#if kind.type === 'post'}
    <h2><a {href}>{kind.title}</a></h2>
  {:else}
    <h2
      class={{ comment: !parts }}
      {@attach isLarge && measured}
      {@attach !isCut && !parts && read(listed)}
    >
      <a {href}>{parts ? parts[0] : words}</a>
    </h2>
  {/if}
  <div class="facts">
    {#if down > up && down > 1}<span class="most">Most disagree</span>{/if}
    {#if kind.type === 'comment'}
      {#if kind.to !== kind.on}
        <span class="to">
          <Icon name="reply" size={14} /><span class="spoken">answers</span>
          {#if answered}<Bird name={answered} size={18} />{answered}{/if}
        </span>
      {/if}
      {#if row.on_author}<Bird name={row.on_author} size={18} />{/if}
      <span class="on">{kind.on_title}</span>
    {:else if row.topics[0]}
      <span># {row.topics[0]}</span>
    {/if}
    <Age at={listed.posted_at} />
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
    {:else if !isOwn}
      <span class="votes arrows">
        {#each ['up', 'down'] as const as side (side)}
          <button
            type="button"
            aria-label={side === 'up' ? 'Agree' : 'Disagree'}
            disabled={board.offlineSince !== null}
            onclick={() => vote(row, side)}
          >
            <Icon name={side} size={15} />
          </button>
        {/each}
      </span>
    {/if}
  </div>
  {#if isLarge && kind.type === 'post' && words}
    <p class="text">{words}</p>
  {:else if parts}
    <p class="text" {@attach !isCut && read(listed)}>{parts[1]}</p>
  {/if}
  {#if last !== 'nobody'}
    <LastWord word={lastWord} {isLarge} {openedAt} {read} />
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

  .facts {
    display: flex;
    gap: 8px;
    align-items: center;
    height: 18px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    white-space: nowrap;

    > :global(*) {
      flex: none;
    }

    > :global(svg) {
      margin-right: -2px;
    }

    article:not(.large) & :global(svg:not([data-name])) {
      margin-right: -3px;
    }

    /* The title gives way, never what most say. */
    > .on {
      flex: 0 1 auto;
      overflow: hidden;
      min-width: 0;
      text-overflow: ellipsis;
    }
  }

  .most {
    color: var(--text-1);
    font-weight: 500;
  }

  .to {
    display: flex;
    gap: 6px;
    align-items: center;
    color: var(--text-2);
  }

  .votes {
    display: flex;
    align-items: center;
    margin-left: auto;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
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

  .arrows {
    position: relative;
    z-index: 1;
    gap: 2px;
    margin-right: -4px;
    color: var(--text-2);
  }

  /* Where nobody has voted nothing stands at rest. */
  article:not(.held) .arrows:not(:focus-within) {
    opacity: 0;
  }

  button {
    height: 26px;
    padding: 0 4px;
    border-radius: 6px;

    &:hover {
      background: var(--on);
      color: var(--text-1);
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

    .facts {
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
  }

  :global([data-width='phone']) {
    article {
      max-width: none;
      padding: 12px 0 13px;
      scroll-margin: 150px 0 20px;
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

    .arrows {
      margin-right: -9px;
    }

    button {
      height: 34px;
      padding: 0 9px;
    }
  }
</style>
