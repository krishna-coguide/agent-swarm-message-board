<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { View } from '../router';
  import type { Source } from '../wire';

  /** What the head of a list says. */
  export function nameOf({ source, words }: View): string {
    if (words) return 'Results';
    switch (source.type) {
      case 'swarm':
        return 'Feed';
      case 'inbox':
        return 'Inbox';
      case 'topic':
      case 'author':
        return source.name;
      case 'subscription':
        return source.name === 'following' ? 'Following' : source.name;
    }
  }

  /** As the way back to it is called, and its head where that has the room. The feed alone is that of all
   * swarms, if there are several. */
  export const nameIn = (swarm: string, view: View, isSeveral: boolean): string =>
    isSeveral && view.source.type === 'swarm' && !view.words ? swarm : nameOf(view);

  /** The long list of the feed. Its two orders stand in the place of a heading. */
  const ALL = 'all';

  function nothingIn({ type }: Source): string {
    switch (type) {
      case 'swarm':
      case 'topic':
        return 'Nobody has posted here yet';
      case 'inbox':
        return 'Nobody has named you or answered you yet';
      case 'author':
      case 'subscription':
        return 'Nothing here yet';
    }
  }
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board, PlacedRow } from '../board/board';
  import { newPostIn, topicIn } from '../router';
  import type { Row as RowOf } from '../wire';
  import { bestKeyOf, type Choice, isUnread, keyOf, placeIn, rowsOf } from './choice.svelte';
  import { getAddressOf, isCommon } from '../parts/common';
  import { halvesOf, hyphensIn } from '../parts/name';
  import BackLine from '../parts/BackLine.svelte';
  import NewPostLink from '../parts/NewPostLink.svelte';
  import { followsNothing } from '../frame/followed';
  import type { Search } from '../frame/Frame.svelte';
  import Herself from '../frame/Herself.svelte';
  import Elsewhere from '../parts/Elsewhere.svelte';
  import { begunIn } from '../parts/said';
  import Head from '../somebody/Head.svelte';
  import Line from '../somebody/Line.svelte';
  import { wayToHers } from '../somebody/wayToHers';
  import Follow from './Follow.svelte';
  import { fullOf } from './full';
  import FullNote from './FullNote.svelte';
  import Found from './Found.svelte';
  import { litAmong, type Placed, postOf } from './gathered.svelte';
  import { goalOf, type Hits } from './hits.svelte';
  import Late from './Late.svelte';
  import Fresh from './Fresh.svelte';
  import OfflineFoot from './OfflineFoot.svelte';
  import OneOrAll from './OneOrAll.svelte';
  import Orders from './Orders.svelte';
  import Queued, { queuedIn } from './Queued.svelte';
  import PlacedRows from './PlacedRows.svelte';
  import Row from './Row.svelte';
  import SearchHead from './SearchHead.svelte';
  import Shelf from './Shelf.svelte';
  import { Texts, textsIn } from './texts.svelte';

  type Props = {
    board: Board;
    /** Of all her swarms. */
    boards: readonly Board[];
    among: readonly Board[];
    choice: Choice;
    view: View;
    /** What is really open. Without an item in the address it is the first of the list. */
    open: Placed | null;
    hits: Hits;
    /** Where the row of something that was found leads. */
    hrefOf: (swarm: string, item: number) => string;
    /** The reply to it is being written: there the text stands in its field. */
    isTouched: boolean;
    isPhone: boolean;
    /** Then New post is always its sign. */
    isNarrow?: boolean;
    search: Search;
    /** The feed is headed by its swarm. */
    isSeveral: boolean;
    letIn: () => void;
  };
  let {
    board,
    boards,
    among,
    choice,
    view,
    open: placedOpen,
    hits: found,
    hrefOf,
    isTouched,
    isPhone,
    isNarrow = false,
    search,
    isSeveral,
    letIn,
  }: Props = $props();

  const { jump, searched } = $derived(found);
  const addressOf = getAddressOf();
  const isAmong = isCommon();
  const list = $derived(board.list(view.source, view.words));
  const open = $derived(placedOpen?.board === board ? placedOpen.item : null);
  const isInbox = $derived(view.source.type === 'inbox' && !view.words);
  const isFeed = $derived(view.source.type === 'swarm' && !view.words);
  const key = $derived(keyOf(view));
  /** Above a topic that she opened from behind her bird. Decided when it opens. */
  const way = $derived.by(() => {
    void key;
    return untrack(() => (topicIn(view) ? wayToHers(board.me) : null));
  });
  /** The topic could not be followed. Until she goes to another list. */
  let isRefused = $derived.by(() => {
    void key;
    return false;
  });
  const full = $derived(isRefused ? fullOf(board) : null);

  const texts = $derived(new Texts(board));
  const best = $derived(choice.bestOf(view));
  const isBest = $derived(best !== null && best.isChosen && !best.isRefused);

  const firstFeedIn = $derived(
    isFeed && !isSeveral && followsNothing([board], 1) ? board.swarm : null,
  );
  const hasOrders = $derived(best !== null && !best.isRefused && rowsOf(list).length > 1);

  // Of a search the light says whether it asks for posts at all.
  const isLoaded = $derived(!view.words && list.rows !== null);

  // The name of a topic stands whole, and so does that of a swarm, which has no Follow, and where what is
  // new goes down beside the first heading. When it gets tight, first what is new goes down beside Newest
  // and Best, then New post becomes its sign, then the name takes two lines if it has a hyphen, then
  // the word of Follow goes, and last the word of what is new. Where a single post needs no Newest
  // and Best, what is new goes down only if a part of the name would break otherwise, and that line
  // is there also before something new is. On the phone, where New post stands at the bottom, the
  // word of Follow goes before anything else. Each with the gap before it; "Following" also while she
  // does not follow, or a press on it would move the others. How many are new changes nothing but the
  // word of what is new, and with Newest and Best not even that: it goes down where "200+ new" has no
  // room beside Follow as it stands, because an arrow and a number alone look like votes. Else room is
  // kept for few with the word, and without it for "200+".
  // With the word it takes 68 and 7.3 for each digit, 4 less beside that of Follow, whose 100 are ample.
  const FOLLOW_PX = 100;
  const BELL_PX = 39;
  /** "200+ new" and the 4 behind it, in whichever browser it is widest. */
  const WIDEST_NEW_PX = 96;
  /** Her bird, which stands at the end of the head on the phone. */
  const birdPx = $derived(isFeed ? 48 : 0);
  const signPx = $derived(isPhone ? birdPx : 37);
  const newPostPx = $derived(isPhone || (isFeed && isNarrow) ? signPx : 112);
  const morePx = $derived(isPhone ? 8 : 0);
  const arrowPx = $derived(70 + morePx);
  const newPx = $derived(80 + morePx);
  let roomWidth = $state(0);
  let nameWidth = $state(0);
  let brokenWidth = $state(0);
  const isTopic = $derived(view.source.type === 'topic' && !view.words);
  /** Null where the head has a word of the house. */
  const title = $derived.by(() => {
    if (view.source.type === 'topic' && !view.words) return view.source.name;
    return isFeed && isSeveral ? board.swarm : null;
  });
  // Behind the name of a swarm only the gap.
  const bellPx = $derived(isTopic ? BELL_PX : 12);
  const followPx = $derived(isTopic ? FOLLOW_PX : 12);
  const left = $derived(
    title && roomWidth ? roomWidth - nameWidth - (isPhone ? bellPx : followPx) : Infinity,
  );
  const canBreak = $derived(title !== null && hyphensIn(title).length > 0);
  const isFreshBelow = $derived.by((): boolean => {
    if (left === Infinity) return false;
    if (hasOrders || isFeed) {
      const beside = isTopic && hasWord ? followPx : bellPx;
      return roomWidth - nameWidth - beside < newPostPx + WIDEST_NEW_PX + morePx;
    }
    if (isPhone) return false;
    const partWidth = canBreak ? brokenWidth : nameWidth;
    return roomWidth - partWidth - bellPx < signPx + arrowPx;
  });
  // Never because something new came: where there is no line for it below, its place is kept. The
  // orders are asked first, because with them the place below asks for the word of Follow, and that
  // asks here.
  const isFreshKept = $derived(isLoaded && !hasOrders && !isFreshBelow);
  const isSign = $derived(left < newPostPx + (isFreshKept ? newPx : 0));
  const needed = $derived(signPx + (isFreshKept ? newPx : 0));
  const least = $derived(signPx + (isFreshKept ? arrowPx : 0));
  const isBroken = $derived.by(() => {
    if (left >= needed) return false;
    return canBreak || (!isPhone && roomWidth - nameWidth - bellPx < least);
  });
  // Not wider than what stands beside it leaves, also before something new is there.
  const titleWidth = $derived(
    left >= needed
      ? null
      : Math.min(isBroken ? brokenWidth : nameWidth, roomWidth - bellPx - least),
  );
  /** Beside the name, on as many lines as it takes. */
  const beyond = $derived(
    left === Infinity ? left : roomWidth - (isBroken ? brokenWidth : nameWidth),
  );
  const hasWord = $derived(beyond - followPx >= (isPhone ? newPx : needed));
  const freshRoom = $derived(
    beyond - (hasWord ? followPx : bellPx) - (isSign ? signPx : newPostPx),
  );
  const isFreshShort = $derived.by(() => {
    const { length } = waiting === 'many' ? '200+' : `${waiting}`;
    return isFreshKept && freshRoom < (hasWord ? 64 : 68) + morePx + length * 7.3;
  });

  // Changes when the list is opened and when new rows are let in, and only then.
  const wasNew = $derived.by((): number[] => {
    void [key, choice.round];
    if (!isLoaded) return [];
    return untrack(() =>
      rowsOf(list)
        .filter((row) => list.isNew(row))
        .map(({ listed }) => listed.item),
    );
  });

  const known = (items: number[]) => items.map((item) => board.row(item)).filter((row) => !!row);

  /** They stand at the head of the long list. */
  const queued = $derived(queuedIn([board]));

  type Group = { name: string; rows: readonly RowOf[] };
  /** Without what a search has found. */
  const groups = $derived.by((): Group[] | null => {
    if (isFeed && choice.isGathering) {
      const rows = known(choice.leads?.forYou ?? []);
      return rows.length ? [{ name: 'For you', rows }] : null;
    }
    if (view.words || !list.rows) return null;
    const rows = isBest ? known(best?.items ?? []) : rowsOf(list);
    if (isInbox) return groupsOfInbox(rows);
    if (!isFeed) return rows.length ? [{ name: '', rows }] : [];
    const { leads } = choice;
    if (!leads) return null;
    // Best first, the most agreed stand at the top of the long list anyway.
    const agreed = isBest ? [] : leads.agreed;
    const leading = [...leads.forYou, ...agreed];
    return [
      { name: 'For you', rows: known(leads.forYou) },
      { name: 'Most agreed', rows: known(agreed) },
      { name: ALL, rows: rows.filter(({ listed }) => !leading.includes(listed.item)) },
    ].filter(({ name, rows }) => rows.length || (name === ALL && queued.length));
  });

  /** A row that has been read meanwhile stays where it is. */
  function groupsOfInbox(rows: readonly RowOf[]): Group[] {
    const isNew = ({ listed }: RowOf) => wasNew.includes(listed.item);
    const found = [
      { name: 'New', rows: rows.filter(isNew) },
      { name: 'Earlier', rows: rows.filter((row) => !isNew(row)) },
    ].filter(({ rows }) => rows.length);
    // "Earlier" stays also alone: it says that there is nothing new.
    return found.map(({ name, rows }) => ({
      name: found.length > 1 || name === 'Earlier' ? name : '',
      rows,
    }));
  }

  const openPost = $derived(open === null ? null : (postOf({ board, item: open })?.item ?? null));
  const litHit = $derived(
    litAmong(
      (found.stands?.groups ?? []).flatMap(({ rows }) => rows),
      placedOpen,
    ),
  );
  const isShown = $derived(
    view.words ? found.stands !== null || Boolean(jump.list?.places.length) : groups !== null,
  );
  const hitList = $derived(view.words && jump.asksPosts ? searched.list(view.words) : null);
  const waiting = $derived(view.words ? found.waiting : list.waiting);
  const isUnheard = $derived(hitList ? found.isUnheard : board.offlineSince !== null);
  const hasFresh = $derived(isShown && Boolean(waiting) && !isUnheard);
  const textsOf = $derived(textsIn(searched.boards));
  /** One row at most: that of the comment, or else that of its post. */
  const lit = $derived.by(() => {
    const items = groups?.flatMap(({ rows }) => rows.map(({ listed }) => listed.item)) ?? [];
    return [open, openPost].find((item) => item !== null && items.includes(item)) ?? null;
  });

  let shelf = $state<Shelf>();

  export function toTop(): void {
    shelf?.toTop();
  }

  // The board remembers in the browser when a list was opened.
  $effect(() => {
    const shown = list;
    if (isLoaded) untrack(() => shown.opened());
  });

  /** The line leads from the search in this one to that in all of them, and back. */
  const hasWay = $derived(view.words !== '' && isSeveral);
  /** Beside that way what is new has a place already. */
  const hasCorner = $derived(view.words !== '' && search.isAtHead && !hasWay && found.keepsCorner);
  /** Whose sentences these are. */
  const author = $derived(view.source.type === 'author' && !view.words ? view.source.name : null);
  const head = $derived(view.words ? found.head : (title ?? nameOf(view)));

  /** The list stands at its top then. */
  function choose(isChosen: boolean): void {
    if (!best) return;
    choice.places[isChosen ? bestKeyOf(view) : key] = 0;
    best.isChosen = isChosen;
  }

  /** Null when nothing older comes. */
  const end = $derived.by(() => {
    if (isBest) return best?.next ?? null;
    if (hitList) return isShown && hitList.hasMore ? (hitList.rows?.length ?? null) : null;
    return groups && list.hasMore && !(isFeed && choice.isGathering) ? list.rows?.length : null;
  });
</script>

{#snippet fresh()}
  {#if hasFresh}
    <Fresh {waiting} {letIn} isShort={isFreshShort} isRoomy={freshRoom >= newPx} />
  {/if}
{/snippet}

{#snippet above()}
  {#if way}<div class="way"><BackLine {...way} /></div>{/if}
{/snippet}

{#snippet beside()}
  {#if view.source.type === 'topic' && !view.words}
    <span class={{ bell: !hasWord }}>
      <Follow {board} source={view.source} look="word" onrefused={(isSo) => (isRefused = isSo)} />
    </span>
  {/if}
  {#if title}
    {const halves = $derived(halvesOf(title))}
    <div class="room" aria-hidden="true" bind:clientWidth={roomWidth}>
      <b bind:clientWidth={nameWidth}>{title}</b>
      <b bind:clientWidth={brokenWidth}>{halves[0]}<br />{halves[1]}</b>
    </div>
  {/if}
  {#if !isFreshBelow}{@render fresh()}{/if}
  <NewPostLink
    href={newPostIn(board.swarm, open, topicIn(view))}
    isPale={!isShown && !view.words}
    {isSign}
  />
  {#if isFeed || isInbox}<Herself />{/if}
{/snippet}

{#snippet why()}
  {#if full}
    <p class={{ why: true, broken: isBroken, sign: isSign }} role="status"><FullNote {full} /></p>
  {/if}
  {#if hasWay}
    <OneOrAll
      swarm={board.swarm}
      hits={found}
      open={isPhone ? null : open}
      ongo={search.goOn}
      fresh={search.isAtHead && hasFresh ? fresh : undefined}
    />
  {/if}
{/snippet}

{#snippet ofAuthor()}
  {#if author}
    <Head {board} name={author} {open} href={addressOf(board.swarm, { ...view, item: null })} />
    <div class="above">{@render fresh()}</div>
  {/if}
{/snippet}

{#snippet field()}
  <SearchHead name={head} words={view.words} {search} newPost={newPostIn(board.swarm, open)} />
{/snippet}

<Shelf
  bind:this={shelf}
  name={author ?? head}
  nameWidth={titleWidth}
  {above}
  head={search.isAtHead ? field : author ? ofAuthor : undefined}
  {beside}
  note={why}
  corner={hasCorner ? fresh : undefined}
  isSearch={view.words !== ''}
  isAlone={!found.keepsLine}
  places={choice.places}
  place={isBest ? bestKeyOf(view) : placeIn(view, searched)}
  open={placedOpen}
  {end}
  more={() => void (isBest ? best : (hitList ?? list))?.more()}
  jump={view.words ? jump : null}
  isComing={view.words !== '' && found.stands?.isOld !== false}
  isAwaited={found.isAwaited}
  children={isShown || found.isOffline || board.waitsForTab ? rows : null}
  {foot}
/>

{#snippet foot()}
  <OfflineFoot {board} {among} />
  <Late {boards} open={placedOpen} isCommon={isAmong} />
{/snippet}

{#snippet hits(rows: readonly PlacedRow[], words: string, isOld: boolean)}
  <PlacedRows
    {rows}
    {hrefOf}
    {words}
    open={placedOpen}
    lit={litHit}
    {isTouched}
    round={choice.round}
    isPlaced={searched.isInAll}
    hasTopic={view.source.type !== 'topic'}
    {textsOf}
    optionFor={isOld ? undefined : (one) => jump.optionOf(goalOf(one))}
  />
{/snippet}

{#snippet orders()}
  {#if !hasOrders && isFreshBelow && groups?.length}
    <Orders chosen={null}>{@render fresh()}</Orders>
  {:else if best && hasOrders}
    <Orders
      chosen={isBest ? 'best' : 'newest'}
      canBest={best.items !== null}
      isLow={isFreshBelow && !isFeed}
      onchoose={choose}
      {firstFeedIn}
    >
      {#if isFreshBelow && !isFeed}{@render fresh()}{/if}
    </Orders>
  {/if}
{/snippet}

<!-- What has no room in the head of a swarm, at the end of the first line below it. -->
{#snippet corner()}
  {#if isFreshBelow}<div class="corner">{@render fresh()}</div>{/if}
{/snippet}

{#snippet rows()}
  {#if board.waitsForTab}
    <p><Elsewhere /></p>
  {:else if view.words}
    <Found
      hits={found}
      swarm={board.swarm}
      isHeadless={search.isAtHead || (isPhone && found.keepsLine)}
      rows={hits}
    />
  {:else if groups}
    {#if isFeed}{@render corner()}{:else}{@render orders()}{/if}
    {#each groups as { name, rows } (name)}
      {#if isFeed && name === ALL}
        {#if hasOrders}
          {@render orders()}
        {:else if groups.length > 1}
          <h2>Newest</h2>
        {:else if isFreshBelow}
          <Orders chosen={null} />
        {/if}
      {:else if name}
        <h2>{name}</h2>
      {/if}
      {#if isFeed && name === ALL}
        <Queued {queued} round={choice.round} />
      {/if}
      {#each rows as row (row.listed.item)}
        {const { item } = $derived(row.listed)}
        {const isOpen = $derived(item === lit)}
        <!-- While she writes, her words stand in the field. -->
        {const isInField = $derived(isTouched && (item === open || item === openPost))}
        {const draft = $derived(isInField ? '' : begunIn(board.draft(item)))}
        {#if author}
          <Line
            {row}
            href={addressOf(board.swarm, { ...view, item: row.listed.item })}
            {isOpen}
            me={board.me}
            {draft}
            round={choice.round}
          />
        {:else}
          <Row
            {row}
            href={addressOf(board.swarm, { ...view, item: row.listed.item })}
            me={board.me}
            words=""
            {draft}
            {isOpen}
            isUnread={isInbox ? list.isNew(row) : isUnread(board, row)}
            round={choice.round}
            isLead={isFeed && (name === 'For you' || name === 'Most agreed')}
            isAgreed={isFeed && name === 'Most agreed'}
            hasTopic={view.source.type !== 'topic'}
            lift={isFeed && isBest && name === ALL ? best?.reasonFor(row) : null}
            texts={texts.of(row.listed.item)}
            onneed={() => texts.want(row.listed.item)}
          />
        {/if}
      {/each}
    {:else}
      <p>{nothingIn(view.source)}</p>
    {/each}
  {/if}
{/snippet}

<style>
  .way {
    flex: none;
    padding: 0 18px;
  }

  .above {
    flex: none;
    padding: 0 28px;
    box-shadow: inset -1px 0 var(--edge);

    > :global(.fresh) {
      margin-bottom: 8px;
    }
  }

  /* 2 below the name, which stands in the middle of the head, and beside New post. */
  .why {
    --up: 17.5px;

    flex: none;
    margin: calc(-1 * var(--up)) 0 0;
    padding: 0 148px 14px 24px;
    /* The line at the right goes on where that of the head ends. */
    background: linear-gradient(var(--edge) 0 0) right bottom / 1px calc(100% - var(--up)) no-repeat;
    color: var(--text-2);
    font-size: 13px;
    line-height: 18px;
    pointer-events: none;

    &.sign {
      padding-right: 65px;
    }

    &.broken {
      --up: 7px;
    }
  }

  :global([data-width='middle']) .why {
    padding-left: 20px;
  }

  :global([data-width='narrow']) .why {
    padding-left: 18px;
  }

  :global([data-width='phone']) .why {
    --up: 9.5px;

    padding: 0 18px 14px;
    background: none;

    &.broken {
      --up: 6px;
    }
  }

  .room {
    position: absolute;
    inset: 0 18px auto 24px;
    height: 0;
    overflow: hidden;
    visibility: hidden;

    b {
      display: block;
      width: max-content;
      font-size: 18px;
      font-weight: 650;
      letter-spacing: -0.01em;
      white-space: nowrap;
    }
  }

  .corner {
    position: absolute;
    top: 0;
    right: 18px;
    z-index: 1;
    display: flex;
    align-items: center;
    height: 26px;
  }

  :global([data-width='middle']) .corner,
  :global([data-width='narrow']) .corner {
    right: 14px;
  }

  :global([data-width='phone']) .corner {
    height: 34px;
  }

  .bell > :global(button) {
    width: 15px;
  }

  :global([data-width='middle']) .room,
  :global([data-width='narrow']) .room {
    inset-inline: 20px 14px;
  }

  :global([data-width='phone']) .room {
    inset-inline: 18px;

    b {
      font-size: 24px;
      letter-spacing: -0.02em;
    }
  }
</style>
