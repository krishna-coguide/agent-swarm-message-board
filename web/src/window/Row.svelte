<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import { directionOf, firstRightToLeft, isRightToLeft } from '../markdown/hidden';
  import { drawnWords } from '../markdown/words';
  import Age from '../parts/Age.svelte';
  import Icon from '../parts/Icon.svelte';
  import { saidIn } from '../parts/said';
  import Rated from '../parts/Rated.svelte';
  import { isDisputed } from '../parts/Votes.svelte';
  import WholeNames from '../parts/WholeNames.svelte';
  import type { Row } from '../wire';
  import Begun from './Begun.svelte';
  import { firstIn, fromFirstFound, type Piece, piecesOf, wordsOf } from './found';
  import { whole } from './whole';

  type Props = {
    row: Row;
    href: string;
    me: string;
    /** Said where rows of several swarms stand together. */
    swarm?: string | null;
    /** What was searched, empty if this is no search. */
    words: string;
    /** What the reader began to write on this post. */
    draft: string;
    isOpen: boolean;
    isUnread: boolean;
    /** Another one each time the list is made anew. */
    round: number;
    /** It stands under "For you" or "Most agreed". */
    isLead: boolean;
    /** It stands under "Most agreed" until the list is made anew, whatever comes. */
    isAgreed: boolean;
    /** Left out where every row has the same one. */
    hasTopic: boolean;
    /** Why it stands higher than its votes and its age say: a topic she follows, or its author. */
    lift?: { topic: string } | 'author' | null;
    /** A post of hers that is not stored yet, and until when it waits. */
    waits?: string | null;
    /** All of the text, once it was asked for: its words, its files' names, and as it was written. */
    texts: string[] | undefined;
    /** What was searched stands further down than a row reaches, and the row is on view. Gives back
     * what is called when it is no longer. */
    onneed: () => () => void;
  };
  let {
    row,
    href,
    me,
    swarm = null,
    words,
    draft,
    isOpen,
    isUnread,
    round,
    isLead,
    isAgreed,
    hasTopic,
    lift = null,
    waits = null,
    texts,
    onneed,
  }: Props = $props();

  const listed = $derived(row.listed);
  const kind = $derived(listed.kind);
  const rating = $derived(listed.rating);
  const balance = $derived(listed.votes.up - listed.votes.down);
  const side = $derived(balance < 0 ? 'down' : 'up');
  const isMost = $derived(isDisputed(listed.votes));
  // Said only if it was so when the list was made, or a vote would move what she looks at.
  const wasMost = $derived.by(() => {
    void round;
    return !isAgreed && untrack(() => isMost);
  });
  const hasCounts = $derived(balance !== 0 || row.comments > 0 || wasMost);
  const said = $derived(saidIn(listed));
  // The reader's own name stands out.
  const parts = $derived(said.split(new RegExp(`(?<![\\w/.-])(@${me})(?![\\w-])`)));
  const inTitle = $derived(kind.type === 'post' ? piecesOf(kind.title, words) : []);
  /** What the title does not have of it. */
  const sought = $derived.by(() => {
    if (kind.type !== 'post') return words;
    const { title } = kind;
    return wordsOf(words)
      .filter((word) => firstIn(title, word) < 0)
      .join(' ');
  });
  const isFurtherDown = $derived(sought !== '' && firstIn(listed.opening ?? '', sought) < 0);
  // An address is in none of its words, but the server has found it there.
  const text = $derived(
    (isFurtherDown && texts?.find((text) => firstIn(text, sought) >= 0)) || (listed.opening ?? ''),
  );
  // Not by what is shown of it: that can begin with a word of another language.
  const direction = $derived(directionOf(text));
  const opening = $derived.by(() => {
    // The one line of a post has room for a dozen letters in the narrowest list.
    const before = kind.type === 'post' ? 5 : undefined;
    const found = fromFirstFound(text, sought, before);
    return piecesOf(drawnWords(found), words);
  });
  /** To the end of the first word that is marked, and of those that follow directly. */
  const upTo = $derived.by(() => {
    let end = opening.findIndex(({ isFound }) => isFound) + 1;
    while (opening[end]?.text.trim() === '' && opening[end + 1]?.isFound) end += 2;
    return end;
  });
  /** To there, and to the end of an English passage that goes on behind it: in a line from right to left
   * it lies between what was found and the edge. */
  const needed = $derived.by(() => {
    const [all, before] = [opening, opening.slice(0, upTo)].map((pieces) =>
      pieces.map(({ text }) => text).join(''),
    ) as [string, string];
    if (isRightToLeft(opening[upTo - 1]?.text ?? '')) return before;
    const rest = firstRightToLeft(all.slice(before.length));
    return rest < 0 ? all : all.slice(0, before.length + rest);
  });
  /** More letters would not fit beside the bird. */
  const MOST_NEEDED = 30;

  /** Among several swarms it never goes, and has a line below if it needs one. */
  const reason = $derived(swarm ? { 'data-sinks': '' } : { 'data-whole': '' });

  const needsText: Attachment = (element) => {
    if (!isFurtherDown) return;
    let leave: (() => void) | undefined;
    const watcher = new IntersectionObserver((entries) => {
      leave?.();
      leave = entries.at(-1)?.isIntersecting ? onneed() : undefined;
    });
    watcher.observe(element);
    return () => {
      watcher.disconnect();
      leave?.();
    };
  };

  // Read, a title is lighter and can need a line less. Until the list is made anew it keeps the
  // height it had, or all rows below would jump up.
  const wasUnread = $derived.by(() => {
    void round;
    return untrack(() => isUnread);
  });
  const keptTitle = $derived.by(() => {
    if (!wasUnread || isUnread) return undefined;
    if (!words) return said;
    return kind.type === 'post' ? kind.title : opening.map(({ text }) => text).join('');
  });
</script>

{#snippet marked(pieces: Piece[])}
  {#each pieces as piece, index (index)}
    {#if piece.isFound}<mark>{piece.text}</mark>{:else}{piece.text}{/if}
  {/each}
{/snippet}

{#snippet when()}
  <span class={{ when: true, until: waits }} data-stays>
    {#if waits}Waits until {waits}{:else}<Age at={listed.posted_at} />{/if}
  </span>
{/snippet}

{#snippet place()}
  {#if swarm}
    <span class="swarm" data-above="wide">
      <Icon name="swarm" size={12} /><span class="spoken">in </span>{swarm}
    </span>
  {/if}
{/snippet}

{#snippet most()}
  {#if wasMost}<span class={{ most: true, past: !isMost }} data-stays>Most disagree</span>{/if}
{/snippet}

<a
  class={{
    row: true,
    unread: isUnread,
    lead: isLead,
    said: kind.type === 'comment',
    found: words !== '',
    further: isFurtherDown,
    waits,
  }}
  {href}
  aria-current={isOpen ? 'true' : undefined}
  data-item={waits ? undefined : listed.item}
  {@attach needsText}
>
  <span class="bird"><Bird name={listed.author} size={36} grey={rating?.badly} /></span>
  <span class="words">
    <span class="title" data-kept={keptTitle}>
      <bdi dir={words && kind.type === 'comment' ? direction : undefined}>
        {#if words}
          {@render marked(kind.type === 'post' ? inTitle : opening)}
        {:else}
          {#each parts as part, index (index)}
            {#if index % 2}<span class="you">{part}</span>{:else}<WholeNames text={part} />{/if}
          {/each}
        {/if}
      </bdi>
    </span>
    <span
      class={{
        facts: true,
        placed: swarm,
        rated: kind.type === 'post' && !sought && rating?.badly === true,
      }}
      {@attach whole}
    >
      {#if kind.type === 'comment' && swarm}
        <b data-breaks>{listed.author}</b>
        {@render place()}
        {@render when()}
        {@render most()}
      {:else if kind.type === 'comment'}
        <b data-breaks={wasMost ? '' : undefined}>{listed.author}</b>
        <span class="about">
          <Icon name="talk" size={15} />
          <bdi class="on">{kind.on_title}</bdi>
        </span>
        {@render most()}
        <span class="count"><Age at={listed.posted_at} /></span>
      {:else}
        {#if sought}
          <span class="hit">
            <b>{listed.author}</b>
            {#if direction === 'rtl' && needed.length <= MOST_NEEDED}
              <!-- In two boxes the words of an English passage would change places. -->
              <span class="turned" dir="rtl" data-needed={needed}>
                <span>{@render marked(opening)}</span>
              </span>
            {:else}
              <span>{@render marked(opening.slice(0, upTo))}</span>
              <span class="on"><span>{@render marked(opening.slice(upTo))}</span></span>
            {/if}
          </span>
        {:else}
          <b data-breaks={rating?.badly || wasMost || swarm ? '' : undefined}>{listed.author}</b>
          <span class={{ about: true, counted: hasCounts }}>
            {#if rating?.badly}<Rated {rating} />{/if}
            {#if lift === 'author'}<span class="topic" {...reason}>you follow</span>{/if}
            {#if typeof lift === 'object' && lift}
              <span class="topic" {...reason}>you follow {lift.topic}</span>
            {:else if hasTopic && listed.topics[0]}
              <span class="topic" data-whole>{listed.topics[0]}</span>
            {/if}
          </span>
          {@render place()}
          {@render when()}
        {/if}
        {#if hasCounts}
          <span class="counts">
            {@render most()}
            <span
              class={{ count: true, mine: listed.votes.mine === side }}
              data-stays={wasMost || !balance ? undefined : ''}
            >
              {#if balance}
                <Icon name={side} size={15} /><span class="spoken">{side}</span>{Math.abs(balance)}
              {/if}
            </span>
            <span class="count" data-stays={wasMost ? undefined : ''}>
              {#if row.comments}
                <Icon name="talk" size={15} />{row.comments}<span class="spoken">
                  {row.comments === 1 ? 'comment' : 'comments'}
                </span>
              {/if}
            </span>
          </span>
        {/if}
      {/if}
    </span>
    {#if kind.type === 'comment' && swarm}
      <span class="under"><Icon name="talk" size={15} /><bdi>{kind.on_title}</bdi></span>
    {/if}
    {#if rating?.badly && kind.type === 'post' && sought}
      <span class="facts"><Rated {rating} /></span>
    {/if}
    {#if swarm && kind.type === 'post' && sought}
      <span class="facts placed where" {@attach whole}>{@render place()}</span>
    {/if}
    <Begun {draft} {me} />
  </span>
</a>

<style>
  .row {
    display: grid;
    grid-template-columns: 36px 1fr;
    gap: 0 14px;
    padding: 12px 20px 12px 14px;
    border-radius: 11px 0 0 11px;
    color: var(--text-2);
    text-decoration: none;
    scroll-margin: 12px;
  }

  .row:hover {
    background: var(--hover);
  }

  .row[aria-current] {
    background: var(--sheet);
    box-shadow:
      inset 1px 0 var(--edge),
      inset 0 1px var(--edge),
      inset 0 -1px var(--edge);
  }

  .row:focus-visible {
    outline-offset: -2px;
  }

  .words {
    display: block;
    min-width: 0;
  }

  .title {
    display: block;
    margin-bottom: 3px;
    font-size: 14.5px;
    line-height: 20px;
    text-align: left;
    text-wrap: pretty;
    overflow-wrap: anywhere;
    /* Marks piled on a letter would be painted over the other rows. */
    clip-path: inset(-4px);
  }

  .unread .title {
    color: var(--text-1);
    font-weight: 500;
  }

  .unread.lead .title {
    font-weight: 600;
  }

  /* Out of sight, and not read aloud. */
  .title[data-kept] {
    display: grid;

    > bdi,
    &::after {
      grid-area: 1 / 1;
    }

    &::after {
      font-weight: 500;
      content: attr(data-kept);
      visibility: hidden;
    }
  }

  .lead .title::after {
    font-weight: 600;
  }

  .found.said .title,
  .row[aria-current] .title {
    color: var(--text-1);
  }

  .said .title {
    overflow: hidden;
    max-height: 2lh;

    > bdi {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }
  }

  /* As high before the words around what was found are there as with them. */
  .further.said .title {
    height: 2lh;
  }

  .waits .title {
    color: var(--text-3);
  }

  .until {
    color: var(--text-1);
    font-weight: 500;
    white-space: nowrap;
  }

  .you {
    color: var(--you-text);
    white-space: nowrap;
  }

  .facts {
    --gap: 8px;

    display: flex;
    align-items: center;
    gap: var(--gap);
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    white-space: nowrap;
  }

  .about,
  .counts {
    display: contents;
  }

  /* Where a name is cut beside what else stands there, a second line takes what is said about the
   * author or where. */
  .facts:global([data-broken]) {
    flex-wrap: wrap;
    align-content: flex-start;
    gap: 0 var(--gap);
    height: 36px;
    padding-bottom: 18px;

    > b {
      flex: 9999 1 0;
      max-width: max-content;
    }

    /* Ends the first line. */
    &::after {
      width: 100%;
      content: '';
    }

    > .about {
      display: flex;
      flex: 1 1 0;
      order: 1;
      align-items: center;
      gap: var(--gap);
      min-width: 0;
    }
  }

  /* Beside the longest names there is room only for the age. The numbers give way, into a line out
   * of sight, and the words last. */
  .facts:global([data-broken~='all']) {
    > .most,
    > .counts {
      order: 1;
    }

    > .counts {
      display: flex;
      flex: 1 1 0;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0 var(--gap);
      overflow: hidden;
      height: 18px;

      /* Alone in a line the words would be cut, not wrapped. */
      &::before {
        width: 1px;
        height: 18px;
        margin-right: calc(-1px - var(--gap));
        content: '';
      }
    }

    > .counted {
      flex: none;
    }

    .topic:not([data-sinks]) {
      display: none;
    }
  }

  .swarm {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
  }

  /* With its swarm that is what takes the second line, and the numbers go along. The topic comes back
   * if there is room for it then. */
  .placed:global([data-broken]) {
    --below: calc(20px * (var(--lines, 2) - 1));

    height: calc(18px + var(--below));
    padding-bottom: var(--below);

    &::after {
      height: 2px;
    }

    > .about {
      display: contents;
    }

    > .swarm,
    > .most,
    > .counts {
      order: 3;
    }

    .topic {
      flex: 1 1 0;
      max-width: max-content;
    }

    /* The comments give way first and then the votes, each whole, into a line out of sight. */
    > .counts {
      display: flex;
      flex: 1 1 0;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0 var(--gap);
      overflow: hidden;
      height: 18px;

      &::before {
        width: 1px;
        height: 18px;
        margin-right: calc(-1px - var(--gap));
        content: '';
      }
    }
  }

  /* Where not even the name and the record of its author stand side by side, that has a line of its
   * own. */
  .placed.rated:global([data-broken~='all']) {
    &::before {
      order: 2;
      width: 100%;
      height: 2px;
      content: '';
    }

    > .about > :global(.badly) {
      flex: none;
      order: 1;
    }
  }

  /* In the narrowest list the longest name stands alone. */
  .placed:global([data-broken~='name']:not([data-broken~='sunk'])) {
    > .when {
      order: 3;
    }

    &.rated > .when {
      order: 1;
    }
  }

  /* Beside what says why the row is there the age is the first that goes down: behind the swarm, or
   * alone. */
  .facts:global([data-broken~='aged']) {
    > .about {
      display: contents;
    }

    > .when {
      order: 3;
    }

    .topic {
      flex: 1 1 0;
      max-width: max-content;
    }
  }

  /* What says why the row is there is never cut. Without room beside the name it stands before the age,
   * behind the swarm if there is room for both. */
  .placed:global([data-broken~='sunk']) {
    [data-sinks] {
      flex: none;
      max-width: 100%;
      white-space: normal;
      overflow-wrap: anywhere;
    }

    [data-sinks],
    > .when,
    > .most,
    > .counts {
      order: 4;
    }
  }

  /* Side by side they go one line further. */
  .placed:global([data-broken~='apart']) > .swarm {
    flex: 0 0 100%;
  }

  /* Beside the longest swarm the words and the numbers have a line of their own too. The age comes
   * along if it found no room either. */
  .placed:global([data-broken~='low']) {
    align-items: flex-end;

    > .most,
    > .counts {
      margin-top: 2px;
    }

    > .counts {
      flex-basis: auto;
    }
  }

  /* A swarm that is wider than the whole line breaks, as in the side. */
  .placed:global([data-broken~='wide']) > .swarm {
    flex: 0 0 100%;
    align-items: flex-start;
    white-space: normal;
    overflow-wrap: anywhere;
    text-wrap: balance;

    > :global(svg) {
      flex: none;
      margin-top: 3px;
    }
  }

  /* What was found has the line above for itself. */
  .where {
    margin-top: 2px;

    /* There it begins with the end of an empty first line. */
    &:global([data-broken]) {
      margin-top: 0;
    }
  }

  /* The post that a comment stands under. */
  .under {
    display: flex;
    gap: 8px;
    margin-top: 2px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;

    > :global(svg) {
      flex: none;
      margin-top: 2px;
    }

    > bdi {
      display: -webkit-box;
      overflow: hidden;
      min-width: 0;
      text-align: left;
      text-wrap: pretty;
      overflow-wrap: anywhere;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }
  }

  /* What was found is never cut. The numbers give way first, into a line out of sight, and then the
   * name. */
  .facts:has(.hit) {
    flex-wrap: wrap;
    overflow: hidden;
    height: 18px;
  }

  .hit {
    display: flex;
    flex: 1 1 auto;
    gap: inherit;
    min-width: 0;
    max-width: 100%;

    > * {
      flex: none;
    }

    > b {
      flex: 0 1 auto;
    }

    /* At least as wide as what is needed of it, and the dots. */
    > .turned {
      flex: 1 0 auto;
      max-width: calc(100% - var(--gap));
      white-space: pre;

      &::before {
        display: block;
        height: 0;
        padding-inline-end: 1em;
        content: attr(data-needed);
        visibility: hidden;
      }

      > span {
        display: block;
        overflow: hidden;
        width: 0;
        min-width: 100%;
        text-align: start;
        text-overflow: ellipsis;
      }
    }

    /* The text goes on without a gap. Where not even the dots have room it wraps out of sight. */
    > .on {
      display: flex;
      flex: 1 1 0;
      flex-wrap: wrap;
      width: 0;
      height: 1lh;
      margin-left: calc(-1 * var(--gap));
      white-space: pre;

      &::before {
        width: 1px;
        height: 1lh;
        margin-right: -1px;
        content: '';
      }

      > span {
        flex: 1 1 1em;
        overflow: hidden;
        min-width: 0;
        text-overflow: ellipsis;
      }
    }
  }

  b {
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-2);
    font-weight: 500;
  }

  /* It gets only the room that the name leaves. */
  .on {
    flex: 1;
    text-align: left;
  }

  .on,
  .topic {
    overflow: hidden;
    min-width: 0;
    text-overflow: ellipsis;
  }

  .count {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    margin-left: auto;
    font-variant-numeric: tabular-nums;
  }

  .most {
    flex: none;
    margin-left: auto;
    font-weight: 500;
    color: var(--text-2);
  }

  .most + .count {
    margin-left: 0;
  }

  .unread .most,
  .row[aria-current] .most {
    color: var(--text-1);
  }

  .past {
    visibility: hidden;
  }

  .count + .count {
    min-width: 32px;
    margin-left: 4px;
  }

  mark {
    border-radius: 3px;
    background: var(--press);
    box-shadow: 0 0 0 1px var(--press);
    color: var(--text-1);
  }

  .mine :global(svg) {
    fill: currentColor;
  }

  :global([data-width='middle']) .row,
  :global([data-width='narrow']) .row {
    grid-template-columns: 32px 1fr;
    gap: 0 12px;
    padding: 12px 14px 12px 12px;
  }

  :global([data-width='middle']) .bird :global(svg),
  :global([data-width='narrow']) .bird :global(svg) {
    width: 32px;
    height: 32px;
  }

  :global([data-width='narrow']) {
    .row {
      padding: 12px 12px 12px 10px;
    }

    .facts {
      --gap: 6px;
    }

    .count + .count {
      min-width: 30px;
      margin-left: 2px;
    }
  }

  :global([data-width='phone']) {
    .row {
      padding: 13px 18px;
      border-radius: 0;
    }

    .row[aria-current] {
      background: none;
      box-shadow: none;
    }

    .row[aria-current]:not(.unread) .title,
    .row[aria-current]:not(.unread) .most {
      color: var(--text-2);
    }

    .title {
      font-size: 15.5px;
      line-height: 21px;
    }
  }
</style>
