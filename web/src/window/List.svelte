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
  import { getAbortSignal, tick, untrack } from 'svelte';
  import type { Board } from '../board/board';
  import { clockOf } from '../parts/age';
  import { waitIn } from '../parts/busy';
  import { addressOf, sentPostIn, topicIn } from '../router';
  import { isPost, type PostSent } from '../writing/sent';
  import { apartOf } from './apart';
  import type { Row as RowOf, Topic } from '../wire';
  import { bestKeyOf, type Choice, isUnread, keyOf, rowsOf } from './choice.svelte';
  import { hyphensIn } from '../parts/name';
  import NewPostLink from '../parts/NewPostLink.svelte';
  import Find from '../frame/Find.svelte';
  import type { Search } from '../frame/Frame.svelte';
  import Herself from '../frame/Herself.svelte';
  import InSwarm from '../frame/InSwarm.svelte';
  import Elsewhere from '../parts/Elsewhere.svelte';
  import Offline from '../parts/Offline.svelte';
  import { begunIn } from '../parts/said';
  import Head from '../somebody/Head.svelte';
  import Line from '../somebody/Line.svelte';
  import Follow from './Follow.svelte';
  import type { Full } from './full';
  import FullNote from './FullNote.svelte';
  import Late from './Late.svelte';
  import Fresh from './Fresh.svelte';
  import Near from './Near.svelte';
  import Row from './Row.svelte';
  import { ROWS } from './rows';
  import Shelf from './Shelf.svelte';
  import { topicsNear } from './slip';
  import { Texts } from './texts.svelte';

  type Props = {
    board: Board;
    choice: Choice;
    view: View;
    /** What is really open. Without an item in the address it is the first of the list. */
    open: number | null;
    /** The reply to it is being written: there the text stands in its field. */
    isTouched: boolean;
    isPhone: boolean;
    /** Then New post is always its sign. */
    isNarrow?: boolean;
    search: Search;
    /** The feed is headed by its swarm. */
    isSeveral?: boolean;
    letIn: () => void;
  };
  let {
    board,
    choice,
    view,
    open,
    isTouched,
    isPhone,
    isNarrow = false,
    search,
    isSeveral = false,
    letIn,
  }: Props = $props();

  const list = $derived(board.list(view.source, view.words));
  const isInbox = $derived(view.source.type === 'inbox' && !view.words);
  const isFeed = $derived(view.source.type === 'swarm' && !view.words);
  const key = $derived(keyOf(view));
  /** Why the topic can't be followed. Until she goes to another list. */
  let full = $derived.by<Full | null>(() => {
    void key;
    return null;
  });

  const texts = $derived(new Texts(board));
  const best = $derived(choice.bestOf(view));
  const isBest = $derived(best !== null && best.isChosen && !best.isRefused);

  const hasOrders = $derived(best !== null && !best.isRefused && rowsOf(list).length > 1);

  const isLoaded = $derived(list.rows !== null);

  // The name of a topic stands whole, and so does that of a swarm, which has no Follow, and where what is
  // new goes down beside the first heading. When it gets tight, first what is new goes down beside Newest
  // and Best, then New post becomes its sign, then the name takes two lines if it has a hyphen, then
  // the word of Follow goes, and last the word of what is new. Where a single post needs no Newest
  // and Best, what is new goes down only if a part of the name would break otherwise, and that line
  // is there also before something new is. On the phone, where New post stands at the bottom, the
  // word of Follow goes before anything else. Each with the gap before it; "Following" also while she
  // does not follow, or a press on it would move the others.
  const FOLLOW_PX = 100;
  const BELL_PX = 39;
  /** Her bird, which stands at the end of the head on the phone. */
  const birdPx = $derived(isFeed ? 48 : 0);
  const signPx = $derived(isPhone ? birdPx : 37);
  const newPostPx = $derived(isPhone || (isFeed && isNarrow) ? signPx : 112);
  const morePx = $derived(isPhone ? 8 : 0);
  const arrowPx = $derived(56 + morePx);
  const newPx = $derived(80 + morePx);
  const freshPx = $derived(list.waiting === 'many' ? 92 + morePx : newPx);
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
  const isFreshBelow = $derived.by(() => {
    if (hasOrders || isFeed) return left < newPostPx + freshPx;
    if (left === Infinity || isPhone) return false;
    const partWidth = canBreak ? brokenWidth : nameWidth;
    return roomWidth - partWidth - bellPx < signPx + arrowPx;
  });
  /** Wider than what is new, and in the same place. */
  const OFFLINE_PX = 188;
  const isOfflineBelow = $derived(isFeed && (isFreshBelow || left < newPostPx + OFFLINE_PX));
  // Never because something new came: where there is no line for it below, its place is kept.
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
  const isFreshShort = $derived(isFreshKept && !hasWord && beyond - bellPx < needed);

  /** The hyphen nearest to the middle. Only a name without one that is longer than the head breaks in
   * the middle itself, and on the phone it ends in dots. */
  function halvesOf(name: string): [string, string] {
    const middle = Math.ceil(name.length / 2);
    const [at = middle] = hyphensIn(name).sort(
      (a, b) => Math.abs(a - middle) - Math.abs(b - middle),
    );
    return [name.slice(0, at), name.slice(at)];
  }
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

  const REST_MS = 300;
  /** What was searched when the hand last rested. */
  let rested = $state('');
  $effect(() => {
    const { words } = view;
    const timer = setTimeout(() => (rested = words), REST_MS);
    return () => clearTimeout(timer);
  });
  /** What was searched, if it is one word. */
  const word = $derived.by(() => {
    const typed = view.words.trim().toLowerCase();
    return /\s/.test(typed) ? '' : typed;
  });
  $effect(() => {
    const [begun, signal] = [word, getAbortSignal()];
    if (begun) untrack(() => void choice.findMembers(begun, signal));
  });
  const members = $derived(word ? choice.membersOf(word) : []);
  /** Above the posts: who is called exactly so, then whom she follows. */
  function leading(names: string[]): string[] {
    const placeOf = (name: string) =>
      name === word ? 0 : board.following?.authors.includes(name) ? 1 : 2;
    return names.toSorted((a, b) => placeOf(a) - placeOf(b)).slice(0, 3);
  }

  const isNowhere = $derived(view.words !== '' && isLoaded && rowsOf(list).length === 0);
  const apart = $derived.by(() => {
    if (!isNowhere) return null;
    return apartOf(view.words, (words) => {
      if (rested !== view.words) return null;
      const other = board.list(view.source, words);
      return other.rows && rowsOf(other);
    });
  });

  /** The only word, if it is nowhere. It can still be the name of somebody or something. */
  const lone = $derived(apart ? word : '');
  const topics = $derived(board.topics?.topics ?? []);

  /** Nothing is asked for it. */
  const ratingOf = (name: string) =>
    rowsOf(board.list({ type: 'swarm' }, '')).find(({ listed }) => listed.author === name)?.listed
      .rating;

  /** They stand at the head of the long list, in the order she pressed. */
  const waiting = $derived(
    board.unsettled.filter(isPost).flatMap((sent) => {
      const wait = waitIn(sent.state);
      return wait ? [{ sent, until: clockOf(wait.until) }] : [];
    }),
  );
  const asRow = ({ call, by }: PostSent): RowOf => ({
    listed: {
      item: 0,
      author: by,
      posted_at: 0,
      kind: { type: 'post', title: call.title },
      topics: [...call.topics, ...call.new_topics],
      opening: null,
      body: null,
      files: 0,
      rating: null,
      votes: { up: 0, down: 0, mine: 'none' },
    },
    on_author: null,
    to_author: null,
    comments: 0,
    last_item: 0,
    last: 0,
  });

  type Group = { name: string; rows: readonly RowOf[] };
  const groups = $derived.by((): Group[] | null => {
    if (isFeed && choice.isGathering) {
      const rows = known(choice.leads?.forYou ?? []);
      return rows.length ? [{ name: 'For you', rows }] : null;
    }
    // Together, or the members would push down what she is about to press.
    if (!list.rows || !members) return null;
    if (isNowhere) return apart && apart.groups;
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
    ].filter(({ name, rows }) => rows.length || (name === ALL && waiting.length));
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

  /** The post that lies open, also where she came for a comment on it. Null until that is known. */
  const openPost = $derived.by(() => {
    if (open === null) return null;
    const kind = board.row(open)?.listed.kind;
    if (kind) return kind.type === 'comment' ? kind.on : open;
    const { post } = board.thread(open);
    return post && post !== 'gone' ? post.item : null;
  });
  /** One row at most: that of the comment, or else that of its post. */
  const lit = $derived.by(() => {
    const items = groups?.flatMap(({ rows }) => rows.map(({ listed }) => listed.item)) ?? [];
    return [open, openPost].find((item) => item !== null && items.includes(item)) ?? null;
  });

  let shelf = $state<Shelf>();

  /** Enter in the field opens the first of what is found, also if it is still on its way. */
  let isEntered = $derived.by(() => {
    void view.words;
    return false;
  });
  export function enter(): void {
    isEntered = true;
  }
  $effect(() => {
    // Whoever only has such a name comes when typing rests.
    void rested;
    if (!isEntered || !groups) return;
    // By now she does something else.
    if (!document.activeElement?.matches('search input')) {
      isEntered = false;
      return;
    }
    const first = document.querySelector<HTMLElement>(`.rows ${ROWS}`);
    if (!first) return;
    isEntered = false;
    first.focus();
    first.click();
  });

  export function toTop(): void {
    shelf?.toTop();
  }

  // The board remembers in the browser when a list was opened.
  $effect(() => {
    const shown = list;
    if (isLoaded) untrack(() => shown.opened());
  });

  // Back opens a post whose row has perhaps gone out of sight. Another list stands where she left it.
  let before = '';
  $effect(() => {
    void open;
    const isSameList = before === key;
    before = key;
    if (!isSameList || window.navigation?.transition?.navigationType !== 'traverse') return;
    const lit = document.querySelector('section.list a[aria-current]');
    lit?.scrollIntoView({ block: 'nearest' });
  });

  const isWaiting = $derived(view.words !== '' && !groups);
  const isOffline = $derived(isWaiting && board.offlineSince !== null);
  /** Whose sentences these are. */
  const author = $derived(view.source.type === 'author' && !view.words ? view.source.name : null);
  const head = $derived.by(() => {
    if (apart) return apart.head;
    if (isOffline) return view.words;
    return isWaiting && rested === view.words ? 'Searching' : (title ?? nameOf(view));
  });

  /** The list stands at its top then, and the hand stays on the word it has pressed, unless she is
   * writing. */
  async function choose(isChosen: boolean): Promise<void> {
    if (!best) return;
    choice.places[isChosen ? bestKeyOf(view) : key] = 0;
    best.isChosen = isChosen;
    await tick();
    if (document.activeElement !== document.body) return;
    const pressed = document.querySelector<HTMLElement>('.order [aria-pressed="true"]');
    pressed?.focus({ preventScroll: true });
  }

  /** Null when nothing older comes. */
  const end = $derived.by(() => {
    if (isBest) return best?.next ?? null;
    return groups && list.hasMore && !(isFeed && choice.isGathering) ? list.rows?.length : null;
  });
</script>

{#snippet fresh()}
  {#if groups && list.waiting && board.offlineSince === null}
    <Fresh waiting={list.waiting} {letIn} isShort={isFreshShort} />
  {/if}
{/snippet}

{#snippet beside()}
  {#if isInbox}<InSwarm />{/if}
  {#if view.source.type === 'topic' && !view.words}
    <span class={{ bell: !hasWord }}>
      <Follow {board} source={view.source} look="word" onfull={(why) => (full = why)} />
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
  {#if !isOfflineBelow}<Offline {board} />{/if}
  <NewPostLink
    swarm={board.swarm}
    about={open}
    topic={topicIn(view)}
    isPale={!groups && !isWaiting}
    {isSign}
  />
  {#if isFeed || isInbox}<Herself />{/if}
{/snippet}

{#snippet why()}
  {#if !groups && isOfflineBelow}<div class="loading">{@render corner()}</div>{/if}
  {#if full}
    <p class={{ why: true, broken: isBroken, sign: isSign }} role="status"><FullNote {full} /></p>
  {/if}
{/snippet}

{#snippet ofAuthor()}
  {#if author}
    <Head {board} name={author} {open} href={addressOf(board.swarm, { ...view, item: null })} />
    <div class="above">{@render fresh()}</div>
  {/if}
{/snippet}

{#snippet field()}
  <div class="field">
    <h1 class="spoken">{head}</h1>
    <Find
      words={view.words}
      hear={search.hear}
      isAsked={search.isAsked}
      onfocus={search.onfocus}
      onleave={search.leave}
    />
    <NewPostLink swarm={board.swarm} about={open} isSign />
  </div>
{/snippet}

<Shelf
  bind:this={shelf}
  name={author ?? head}
  nameWidth={titleWidth}
  head={search.isAtHead ? field : author ? ofAuthor : undefined}
  {beside}
  note={why}
  isSearch={view.words !== ''}
  isAlone={apart !== null || isOffline}
  places={choice.places}
  place={isBest ? bestKeyOf(view) : key}
  {end}
  more={() => void (isBest ? best?.more() : list.more())}
  children={groups || isOffline || board.waitsForTab ? rows : null}
  foot={late}
/>

{#snippet late()}<Late {board} {open} />{/snippet}

{#snippet topicRows(topics: readonly Topic[])}
  {#each topics as { name } (name)}
    <Near swarm={board.swarm} source={{ type: 'topic', name }} />
  {/each}
{/snippet}

{#snippet orders()}
  {#if !hasOrders && isFreshBelow && groups?.length}
    <div class="order alone">{@render fresh()}</div>
  {:else if best && hasOrders}
    <div class="order" role="group" aria-label="Order">
      <button aria-pressed={!isBest} onclick={() => choose(false)}>Newest</button>
      <button aria-pressed={isBest} disabled={!best.items} onclick={() => choose(true)}>
        Best
      </button>
      {#if isFreshBelow && !isFeed}{@render fresh()}{/if}
    </div>
  {/if}
{/snippet}

<!-- What has no room in the head of a swarm, at the end of the first line below it. -->
{#snippet corner()}
  {#if isOfflineBelow}
    <div class={{ corner: true, low: isFreshBelow }}>
      {#if isFreshBelow}{@render fresh()}{/if}
      <Offline {board} />
    </div>
  {/if}
{/snippet}

{#snippet rows()}
  {#if board.waitsForTab}
    <p><Elsewhere /></p>
  {:else if isOffline}
    {#if !board.isOutdated}<p>The search starts when the connection is back</p>{/if}
  {:else if groups}
    {#if isFeed}{@render corner()}{:else}{@render orders()}{/if}
    {#if search.isAtHead && apart && apart.head !== view.words}<h2>{apart.head}</h2>{/if}
    {#if apart && !lone}<p role="status">{apart.line}</p>{/if}
    {#if members && (!lone || rested === view.words)}
      <!-- An empty box would take the first heading for a second one. -->
      {#if members.length}
        <div class={{ members: !lone }}>
          {#each lone ? members : leading(members) as name (name)}
            <Near
              swarm={board.swarm}
              source={{ type: 'author', name }}
              rating={ratingOf(name)}
              letters={lone ? 0 : word.length}
            />
          {/each}
        </div>
      {/if}
      {#if lone}
        {@render topicRows(topics.filter(({ name }) => name.startsWith(lone)))}
        <p role="status">{apart?.line}</p>
        {@render topicRows(members.length ? [] : topicsNear(lone, topics))}
      {/if}
    {/if}
    {#each groups as { name, rows } (name)}
      {#if isFeed && name === ALL}
        {#if hasOrders}
          {@render orders()}
        {:else if groups.length > 1}
          <h2>Newest</h2>
        {:else if isFreshBelow}
          <div class="order alone"></div>
        {/if}
      {:else if name}
        <h2>{name}</h2>
      {/if}
      {#if isFeed && name === ALL}
        {#each waiting as { sent, until } (sent.id)}
          <Row
            row={asRow(sent)}
            href={sentPostIn(board.swarm, sent.id)}
            me={board.me}
            words=""
            draft=""
            isOpen={false}
            isUnread={false}
            round={choice.round}
            isLead={false}
            isAgreed={false}
            hasTopic
            waits={until}
            texts={undefined}
            onneed={() => () => {}}
          />
        {/each}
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
            words={apart ? name : view.words}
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
      {#if !apart}
        <p>{nothingIn(view.source)}</p>
      {/if}
    {/each}
  {/if}
{/snippet}

<style>
  .field {
    display: flex;
    flex: none;
    gap: 8px;
    align-items: center;
    height: 60px;
    padding: 0 14px 0 8px;
    box-shadow: inset -1px 0 var(--edge);

    :global(search) {
      flex: 1;
      min-width: 0;
      margin: 0;
    }
  }

  .members {
    margin-bottom: 20px;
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

  .loading {
    position: relative;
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

  /* Its right edge stands under that of New post. The line keeps its height. */
  .order > :global(.fresh) {
    margin-block: -5px;
    margin-left: auto;
  }

  .order {
    display: flex;
    gap: 16px;
    padding: 2px 18px 5px 14px;
    color: var(--text-3);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 16px;

    /* As the heading whose place it takes. */
    &:not(:first-child, .corner + *) {
      padding-top: 16px;
    }

    /* What is new stands alone, 8 above the first row, and the line is there before it is. */
    &.alone {
      min-height: 31px;
      padding-bottom: 13px;

      > :global(.fresh) {
        margin-left: 0;
      }
    }

    button {
      position: relative;

      &:enabled:hover,
      &[aria-pressed='true'] {
        color: var(--text-1);
      }

      /* Larger to the finger than the word. */
      &::after {
        position: absolute;
        inset: -9px -8px;
        content: '';
      }
    }
  }

  :global([data-width='middle']) .order {
    padding-inline: 12px 14px;
  }

  :global([data-width='narrow']) .order {
    padding-inline: 10px 14px;
  }

  :global([data-width='phone']) .order {
    padding-inline: 18px;

    > :global(.fresh) {
      margin-block: -9px;
    }
  }
</style>
