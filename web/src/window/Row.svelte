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
  import type { Jump } from '../jump/search.svelte';
  import type { Brought } from '../feeds/brought';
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
    /** While the field leads through the rows: which one this is, and whether it is lit. That it is open is
     * not to be seen then. */
    option?: ReturnType<Jump['optionOf']>;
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
    /** Which word of a sentence has brought it, in a feed of hers. It stands there strong. */
    brought?: Brought | null;
    /** It would leave with the word under her hand, or its feed has ended. */
    isPale?: boolean;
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
    option = {},
    isUnread,
    round,
    isLead,
    isAgreed,
    hasTopic,
    lift = null,
    brought = null,
    isPale = false,
    waits = null,
    texts,
    onneed,
  }: Props = $props();

  const listed = $derived(row.listed);
  const topic = $derived(brought?.topic ?? listed.topics[0]);
  /** What says why the row is there, or why it stands so high, never goes. If its author has brought it,
   * the name says so. */
  const isReasonKept = $derived(
    lift !== null ||
      (hasTopic && brought !== null && brought.topic !== null && !brought.isByAuthor),
  );
  const kind = $derived(listed.kind);
  /** Never cut then. */
  const isShort = $derived(kind.type === 'comment' && kind.on_title.length < 15);
  const rating = $derived(listed.rating);
  const balance = $derived(listed.votes.up - listed.votes.down);
  const side = $derived(balance < 0 ? 'down' : 'up');
  const isMost = $derived(isDisputed(listed.votes));
  // Said only if it was so when the list was made, or a vote would move what she looks at.
  const wasMost = $derived.by(() => {
    void round;
    return !isAgreed && untrack(() => isMost);
  });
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
  const isRecordShown = $derived(kind.type === 'post' && !sought && rating?.badly === true);
  /** Without room beside the record of its author it has a line of its own. */
  const isUnderRecord = $derived(isReasonKept && isRecordShown && !swarm);
  /** Whom others trust least shall not stand there tallest. */
  const canCommentsGo = $derived(wasMost && isRecordShown && !swarm);
  const hasCounts = $derived(balance !== 0 || row.comments > 0 || wasMost);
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

  const reason = $derived({
    'data-whole': isReasonKept ? undefined : '',
    'data-sinks': isReasonKept ? '' : undefined,
    'data-stays': isUnderRecord ? '' : undefined,
  });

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

  /** Why it stands there, in words: a vote makes all of `row` anew, and is not to measure the line. */
  const why = $derived(JSON.stringify([lift, brought]));
  /** Made anew with the list, it is measured anew. And a record that comes meanwhile has its line at once, as
   * does another reason, or the name of its swarm, which goes where that one alone is searched. */
  const facts: Attachment = (line) => {
    void round;
    void isRecordShown;
    void why;
    void swarm;
    return whole(line);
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
  {#if wasMost}<span
      class={{ most: true, past: !isMost }}
      data-stays={isUnderRecord ? undefined : ''}
    >
      Most disagree
    </span>{/if}
{/snippet}

<a
  class={{
    row: true,
    open: isOpen && !option.role,
    unread: isUnread,
    lead: isLead,
    said: kind.type === 'comment',
    found: words !== '',
    further: isFurtherDown,
    waits,
    pale: isPale,
  }}
  {href}
  aria-current={isOpen ? 'true' : undefined}
  {...option}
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
        talk: kind.type === 'comment' && !swarm,
        searched: kind.type === 'post' && sought,
        rated: isRecordShown,
        due: isReasonKept,
        both: isUnderRecord,
      }}
      {@attach facts}
    >
      {#if kind.type === 'comment' && swarm}
        <b class={{ strong: brought?.isByAuthor }} data-breaks>{listed.author}</b>
        {@render place()}
        {@render when()}
        {@render most()}
      {:else if kind.type === 'comment'}
        <b class={{ strong: brought?.isByAuthor }} data-breaks>
          {listed.author}
        </b>
        <span class={{ about: true, short: isShort }}>
          <Icon name="talk" size={15} />
          <bdi class={{ on: true, strong: brought?.isByPost, short: isShort }} data-above>
            {kind.on_title}
          </bdi>
        </span>
        {@render most()}
        <span class="count" data-stays><Age at={listed.posted_at} /></span>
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
          <b class={{ strong: brought?.isByAuthor }} data-breaks>
            {listed.author}
          </b>
          <span class={{ about: true, counted: hasCounts }}>
            {#if isUnderRecord}
              <span class="record" data-above><Rated {rating} /></span>
            {:else if isRecordShown}
              <Rated {rating} />
            {/if}
            {#if lift === 'author'}<span class="topic" {...reason}>you follow</span>{/if}
            {#if typeof lift === 'object' && lift}
              <span class="topic" {...reason}>you follow {lift.topic}</span>
            {:else if hasTopic && topic && !(lift && isUnderRecord)}
              <span
                class={{ topic: true, strong: brought?.topic }}
                {...lift ? { 'data-whole': '' } : reason}
              >
                {topic}
              </span>
            {/if}
          </span>
          {@render place()}
          {@render when()}
        {/if}
        {#if hasCounts}
          <!-- In a search they may go. -->
          <span class="counts" data-clips={words ? undefined : ''}>
            {@render most()}
            <span
              class={{ count: true, mine: listed.votes.mine === side }}
              data-stays={wasMost || isUnderRecord || !balance ? undefined : ''}
            >
              {#if balance}
                <Icon name={side} size={15} /><span class="spoken">{side}</span>{Math.abs(balance)}
              {/if}
            </span>
            <span
              class="count"
              data-stays={wasMost || isUnderRecord ? undefined : ''}
              data-gives={canCommentsGo ? '' : undefined}
            >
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
  /* How a row lies in its list, and the grey one that stands there until it comes, in `Shelf`. */
  :global(:root) {
    --row-above: 12px;
    --row-right: 20px;
    --row-left: 14px;
    --row-bird: 36px;
    --row-gap: 14px;
    --row-title: 20px;
  }

  :global([data-width='middle']),
  :global([data-width='narrow']) {
    --row-right: 14px;
    --row-left: 12px;
    --row-bird: 32px;
    --row-gap: 12px;
  }

  :global([data-width='narrow']) {
    --row-right: 12px;
    --row-left: 10px;
  }

  :global([data-width='phone']) {
    --row-above: 13px;
    --row-right: 18px;
    --row-left: 18px;
    --row-title: 21px;
  }

  .row {
    display: grid;
    grid-template-columns: var(--row-bird) 1fr;
    gap: 0 var(--row-gap);
    padding: var(--row-above) var(--row-right) var(--row-above) var(--row-left);
    border-radius: 11px 0 0 11px;
    color: var(--text-2);
    text-decoration: none;
    scroll-margin: 12px;
  }

  .bird :global(svg) {
    width: var(--row-bird);
    height: var(--row-bird);
  }

  .row:hover {
    background: var(--hover);
  }

  .row.open {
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
    line-height: var(--row-title);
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
  .row.open .title,
  .row[aria-selected='true'] .title {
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

  .bird,
  .words {
    transition: opacity 0.2s;
  }

  /* The ground of the open one stays. */
  .pale > :is(.bird, .words) {
    opacity: 0.4;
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
    --below: calc(18px + 20px * max(0, var(--lines, 2) - 2));

    flex-wrap: wrap;
    align-content: flex-start;
    gap: 0 var(--gap);
    height: calc(18px + var(--below));
    padding-bottom: var(--below);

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

  /* Beside the longest names there is room only for the age. The numbers go down, and where they have no
   * room there either they are clipped, until they get a line of their own. */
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

    &.due > .about {
      flex: 9999 1 0;
      max-width: max-content;
    }

    .topic:not([data-sinks]) {
      display: none;
    }
  }

  .record {
    flex: none;
  }

  .both:global([data-broken]) > .about {
    flex-wrap: wrap;
    row-gap: 2px;
  }

  /* Where two of them have no room side by side, what stands behind takes a third line: the topic below
   * the record, the words below the post. */
  .facts:not(.placed):global([data-broken~='low']) {
    &::before {
      order: 2;
      width: 100%;
      height: 2px;
      content: '';
    }

    &.both > .about {
      display: contents;
    }

    .record {
      order: 1;
    }

    .topic,
    > .most,
    > .counts {
      order: 3;
    }
  }

  /* In the narrowest list the longest name stands alone, and its age goes down with the numbers. What is
   * said about the author and the topic that brought it have a line each. */
  .facts:not(.placed):global([data-broken~='name']) {
    > b {
      flex: 0 0 100%;
      max-width: none;
    }

    &:not(.talk) > .about {
      display: contents;
    }

    > .about > :global(.badly),
    .record {
      order: 1;
    }

    .topic {
      order: 3;
    }

    > :is(.when, .count, .most, .counts) {
      order: 5;
    }

    &::after {
      display: none;
    }

    &.rated::before {
      order: 2;
      width: 100%;
      height: 2px;
      content: '';
    }

    &.due::after {
      display: block;
      order: 4;
      height: 2px;
    }
  }

  /* With a single swarm the reason stands below the name, and takes two lines if it is too long for one. */
  .facts:not(.placed):global([data-broken]) [data-sinks] {
    flex: none;
    max-width: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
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

    /* Each whole, or in a line out of sight. */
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

  /* Where the votes and the comments have no room at the end of a line, they have one of their own. */
  .facts:global([data-broken~='clipped']) > .counts {
    flex: 0 0 100%;
  }

  /* What stands above them breaks, and its last line is short. More room they never take there. */
  .facts:global([data-broken~='beside']) > .counts {
    flex: 0 0 var(--room);
    margin: -18px 0 0 calc(100% - var(--room));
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
  .searched {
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

  .strong {
    color: var(--text-1);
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

  /* With less of the post it would say nothing, and the line breaks. */
  .about > .on {
    min-width: 96px;
  }

  .talk:global([data-broken]) > .about {
    min-width: 119px;
  }

  .about > .short,
  .talk:global([data-broken]) > .short {
    min-width: max-content;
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
  .row.open .most {
    color: var(--text-1);
  }

  .past {
    visibility: hidden;
  }

  .count:global([hidden]) {
    display: none;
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

  :global([data-width='narrow']) {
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
      border-radius: 0;
    }

    .row.open {
      background: none;
      box-shadow: none;
    }

    .row.open:not(.unread) .title,
    .row.open:not(.unread) .most {
      color: var(--text-2);
    }

    .title {
      font-size: 15.5px;
    }
  }

  /* Free on all sides, and its words stand where they did. */
  .row[aria-selected='true'] {
    margin-right: 8px;
    padding-right: calc(var(--row-right) - 8px);
    border-radius: 11px;
    background: var(--on);
  }

  :global([data-width='phone']) .row[aria-selected='true'] {
    margin-left: 8px;
    padding-left: calc(var(--row-left) - 8px);
    border-radius: 12px;
  }

  @media (prefers-reduced-motion: reduce) {
    .bird,
    .words {
      transition: none;
    }
  }
</style>
