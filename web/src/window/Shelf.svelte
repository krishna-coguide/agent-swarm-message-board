<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { onlyWhatLayThere } from '../jump/pressed';
  import type { Jump } from '../jump/search.svelte';

  type Props = {
    name: string;
    /** Where it takes two lines: that of the longer one, so that what is beside it stands near. */
    nameWidth?: number | null;
    /** What stands beside the name. */
    beside: Snippet;
    /** Above the name. */
    above?: Snippet;
    /** In the place of the name and what is beside it. */
    head?: Snippet;
    /** Right below the head, and stays there while the rows scroll. */
    note?: Snippet;
    /** At the right end of a line that stays above the rows. It is there from the start, or they would
     * move for it. A sentence that comes first stands in the same line. */
    corner?: Snippet;
    isSearch: boolean;
    /** Nothing was found, and only what was searched stands there. */
    isAlone?: boolean;
    /** Null while the rows are on their way. */
    children: Snippet | null;
    /** Stands below the rows while they scroll. */
    foot?: Snippet;
    /** Older ones come when the end is in sight. Changes with each time some have come. */
    end?: unknown;
    more?: () => void;
    /** Where each list was left, by its key. Going back to one finds the same place. */
    places: Record<string, number>;
    place: string;
    /** What is open beside it. */
    open?: unknown;
    /** The field leads through the rows. */
    jump?: Jump | null;
    /** What stands there is still that of the letters before, or not all of it. */
    isComing?: boolean;
    /** The most of it is still on its way, below what stands there. */
    isAwaited?: boolean;
  };
  let {
    name,
    nameWidth = null,
    beside,
    above,
    head,
    note,
    corner,
    isSearch,
    isAlone = false,
    children,
    foot,
    end = null,
    more = () => {},
    places,
    place,
    open = null,
    jump = null,
    isComing = false,
    isAwaited = false,
  }: Props = $props();

  let box = $state<HTMLElement>();

  export function toTop(): void {
    box?.scrollTo(0, 0);
  }

  /** With the heading right above it to the head of the list, unless it is in sight anyway. */
  export function toRow(href: string): void {
    const row = box?.querySelector(`a[href="${CSS.escape(href)}"]`);
    if (!box || !row) return;
    const [frame, at] = [box.getBoundingClientRect(), row.getBoundingClientRect()];
    // The line at the foot lies over the end of the box, whose `scroll-padding` it is.
    const covered = parseFloat(getComputedStyle(box).scrollPaddingBottom);
    if (at.top < frame.top || at.bottom > frame.bottom - covered) {
      const above = row.previousElementSibling;
      const head = above?.matches('h2') ? above : row;
      box.scrollBy(0, head.getBoundingClientRect().top - frame.top);
    }
    places[place] = box.scrollTop;
  }

  // Back opens a post whose row has perhaps gone out of sight. Another list stands where she left it.
  let before = '';
  $effect(() => {
    void open;
    const isSameList = before === place;
    before = place;
    if (!isSameList || window.navigation?.transition?.navigationType !== 'traverse') return;
    box?.querySelector('a[aria-current]')?.scrollIntoView({ block: 'nearest' });
  });

  // An arrow has led there, or Back. A light that came by itself moves nothing.
  $effect(() => {
    const id = jump?.reachedId;
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
  });

  /** Only with the rows: the blanks before them are not high enough. */
  const atItsPlace = (key: string): Attachment<HTMLElement> =>
    function place(box) {
      box.scrollTop = places[key] ?? 0;
      const keep = () => {
        places[key] = box.scrollTop;
      };
      box.addEventListener('scroll', keep, { passive: true });
      return () => box.removeEventListener('scroll', keep);
    };

  const goesOn: Attachment = (last) => {
    const watcher = new IntersectionObserver(
      // All that has changed since the last call, the oldest first. Only the last still holds.
      (entries) => {
        if (entries.at(-1)?.isIntersecting) more();
      },
      { root: box, rootMargin: '600px' },
    );
    watcher.observe(last);
    return () => watcher.disconnect();
  };
</script>

{#snippet blank()}
  <div class="blank">
    <i class="tile"></i>
    <div><i class="long"></i><i class="short"></i></div>
  </div>
{/snippet}

<section class={{ list: true, finding: isSearch, alone: isAlone }} aria-label={name} data-keys>
  {#if head}
    {@render head()}
  {:else}
    {@render above?.()}
    <header>
      <h1
        tabindex="-1"
        class={{ broken: nameWidth !== null }}
        style:width={nameWidth === null ? null : `${nameWidth + 1}px`}
      >
        {name}
      </h1>
      {@render beside()}
    </header>
  {/if}
  {@render note?.()}
  <!-- While she types it is one list: made anew with each letter, its birds and texts would be too. -->
  {#key isSearch || place}
    <div
      class="rows"
      bind:this={box}
      id={jump?.list?.id}
      role={jump?.isInField ? 'listbox' : undefined}
      aria-label={jump?.isInField ? 'Found' : undefined}
      {@attach children && !isComing && atItsPlace(place)}
      {@attach isSearch && onlyWhatLayThere}
    >
      {#if corner}<div class="line">{@render corner()}</div>{/if}
      {@render children?.()}
      {#if children && !isAwaited}
        {#if end !== null}
          {#key end}
            <div {@attach goesOn}>{@render blank()}</div>
          {/key}
        {/if}
      {:else}
        <div class="blanks" role="status" aria-label="Loading" data-blank>
          {#each { length: 6 }, index (index)}{@render blank()}{/each}
        </div>
      {/if}
    </div>
  {/key}
  {@render foot?.()}
</section>

<style>
  .list {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  header {
    position: relative;
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    height: 60px;
    padding: 0 18px 0 24px;
    box-shadow: inset -1px 0 var(--edge);
  }

  h1 {
    outline: 0;
    overflow: hidden;
    /* Room for the tails of letters, which are higher than the line on the phone. */
    margin: -6px 8px -6px 0;
    padding: 6px 0;
    color: var(--text-1);
    font-size: 18px;
    font-weight: 650;
    letter-spacing: -0.01em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* The name of a topic is never cut. With three lines the head grows. */
  header:has(> :global(.room)) {
    height: auto;
    min-height: 60px;
    padding-block: 9px;
  }

  header:has(> :global(.room)) h1:not(.broken) {
    flex: none;
  }

  header:has(> :global(.room)) h1 {
    padding-block: 5.5px;
    line-height: 21px;
    overflow-wrap: anywhere;
    text-wrap: balance;
    white-space: normal;
  }

  .rows {
    /* Or what only a screen reader hears hangs out of it, and the whole page can be scrolled. */
    position: relative;
    flex: 1;
    overflow: auto;
    /* The last 44 are for the line that lies there while there is no connection. */
    padding: 0 0 44px 10px;
    scroll-padding-bottom: 44px;
    box-shadow: inset -1px 0 var(--edge);
    scrollbar-width: none;
  }

  /* Where an arrow leads stays so far from the head. */
  .finding .rows {
    scroll-padding-top: 8px;
  }

  /* So high is the line that stays in sight above the rows. */
  .finding .rows:has(> :global(.measure)) {
    --line: 25px;
  }

  /* With what is new in it. A row brings 12 of its own: together that is a sentence of two lines. */
  .finding .rows:has(> .line) {
    --line: 33px;
  }

  .finding .rows:is(:has(> .line), :has(> :global(.measure))) {
    scroll-padding-top: var(--line);
  }

  /* What is new is higher than its line there, and would be cut above. */
  .rows:has(> :global(.order > .fresh)),
  .rows:has(> :global(.corner)) {
    margin-top: -3px;
    padding-top: 3px;
  }

  .rows > :global(h2) {
    padding: 16px 14px 5px;
    color: var(--text-3);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 16px;
  }

  .rows > :global(:is(h2:first-child, .corner + h2)) {
    padding-top: 2px;
  }

  /* From the start, or the rows would move when something new stands in it or beside it. */
  .rows > :global(:is(.corner + :is(h2, .order), .order.low)) {
    padding-bottom: 13px;
  }

  .rows > :global(p) {
    padding: 2px 14px 5px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    overflow-wrap: anywhere;
  }

  .rows > :global(:is(p, .measure) + a) {
    margin-top: 8px;
  }

  .rows > :global(:is(a, .lone) + p) {
    margin-top: 10px;
  }

  /* It stays there while the rows scroll, also when it is empty: one that comes would cover what she is
    reading. */
  .line {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    justify-content: flex-end;
    height: var(--line);
    padding-right: 14px;
    background: var(--list);
    box-shadow: inset -1px 0 var(--edge);
  }

  .rows > .line + :global(h2) {
    padding-top: 2px;
  }

  /* A sentence about all of them lies over it and stays too. One that is longer brings its ground. */
  .rows > .line + :global(p) {
    position: sticky;
    top: 0;
    z-index: 1;
    min-height: var(--line);
    /* The edge of the list goes on beside it. */
    margin: calc(-1 * var(--line)) 1px 0 0;
    box-shadow: none;
    /* As wide as "200+ new", and 12 between. */
    padding: 4px 117px 5px 14px;
    background: linear-gradient(#0000 var(--line), var(--list) var(--line));
    pointer-events: none;
  }

  .rows > .line + :global(p + .measure + a) {
    margin-top: 0;
  }

  .blanks {
    animation: show 0.15s 0.3s both;
    mask: linear-gradient(#000, transparent);
  }

  @keyframes show {
    from {
      opacity: 0;
    }
  }

  /* It lies as the row that comes in its place (`Row`), with a title and what is below that on one line
   * each. */
  .blank {
    display: grid;
    grid-template-columns: var(--row-bird) 1fr;
    gap: 0 var(--row-gap);
    height: calc(2 * var(--row-above) + var(--row-title) + 21px);
    padding: var(--row-above) var(--row-right) var(--row-above) var(--row-left);

    i {
      display: block;
      border-radius: 5px;
      background: var(--on);
    }

    .tile {
      height: var(--row-bird);
      border-radius: 9px;
    }

    .long {
      width: 72%;
      height: 9px;
      margin-top: 5px;
    }

    .short {
      width: 34%;
      height: 7px;
      margin-top: 12px;
    }
  }

  :global([data-width='middle']) {
    header {
      padding-inline: 20px 14px;
    }

    .rows {
      padding-left: 8px;
    }

    .rows > :global(:is(h2, p)) {
      padding-left: 12px;
    }
  }

  :global([data-width='narrow']) {
    header {
      padding-inline: 18px 14px;
    }

    .rows {
      padding-left: 8px;
    }

    .rows > :global(:is(h2, p)) {
      padding-left: 10px;
    }
  }

  :global([data-width='phone']) {
    /* Only what is new is left of it, also while the field above it is empty. */
    .finding:not(.alone) header,
    :global(.searched) header {
      display: contents;

      > :global(:not(.fresh)) {
        display: none;
      }
    }

    /* In the line of "Qualm" above the field, and it stays there. */
    .finding header > :global(.fresh),
    :global(.searched) header > :global(.fresh) {
      position: fixed;
      top: 10px;
      right: 10px;
    }

    header {
      height: 58px;
      padding: 6px 18px 0;
      box-shadow: none;
    }

    .alone header {
      height: 50px;
      padding-top: 8px;
    }

    header h1 {
      font-size: 24px;
      letter-spacing: -0.02em;
    }

    header:has(> :global(.room)) {
      height: auto;
      min-height: 58px;
      padding-block: 6px 0;
    }

    header:has(> :global(.room)) h1:not(.broken) {
      flex: 0 1 auto;
    }

    header:has(> :global(.room)) h1 {
      padding-block: 6px;
      line-height: inherit;
      overflow-wrap: normal;
    }

    header:has(> :global(.room)) h1.broken {
      /* Its first line stands where a single one does. */
      margin-block: 6px 2px;
      line-height: 27px;
    }

    .rows:has(> :global(.order > .fresh)),
    .rows:has(> :global(.corner)) {
      margin-top: -7px;
      padding-top: 7px;
    }

    header:has(> :global(.room)) h1:not(.broken) {
      white-space: nowrap;
    }

    .rows {
      padding: 0 0 44px;
      box-shadow: none;
    }

    .rows > :global(h2) {
      padding-inline: 18px;
    }

    /* Below the field as far as below other rows. */
    :global(.searched) .rows > :global(:is(h2, .order):is(:first-child, .corner + *)) {
      padding-top: 8px;
    }

    .rows > :global(:is(.corner + :is(h2, .order), .order.low)) {
      padding-bottom: 5px;
    }

    .rows > :global(p) {
      padding: 1px 18px 6px;
    }
  }
</style>
