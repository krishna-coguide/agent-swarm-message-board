<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { Width } from './width';

  export type Search = Pick<Finding, 'hear'> & {
    /** On the middle widths, while somebody searches: at the head of the list, or of the page that
     * finds something of its own. */
    isAtHead: boolean;
    /** Back to where she was when she began. */
    leave: () => void;
    /** The cursor is to go into the field, until it is there. */
    isAsked: boolean;
    onfocus: () => void;
    /** The cursor goes back into the field, whose words stay. */
    goOn: () => void;
    /** Where the letters lead. */
    jump?: Jump;
  };

  export type Room = {
    width: Width;
    /** The side lies over what stands beside it, or on the phone what is hers in its place. */
    isUnfolded: boolean;
    isBehind: boolean;
    /** This browser remembers more than one swarm, so "Feed" is that of all, and that of one has the
     * name of its swarm. */
    isSeveral: boolean;
    /** How much lies under the keyboard of a phone, in px. The frame ends above it. */
    covered: number;
    /** Chosen anew by whoever lets new posts in. */
    moving: Moving;
    search: Search;
  };
</script>

<script lang="ts">
  import { onMount, type Snippet, untrack } from 'svelte';
  import type { Board, Sent } from '../board/board';
  import { followClock, setNow } from '../parts/clock.svelte';
  import { isFieldAwaited, isForInput, isTyping } from '../parts/keys';
  import { followOver, layOver, liesOver } from '../parts/over';
  import { type Go, goTo, type View } from '../router';
  import type { Renewing } from '../door/renewal';
  import type { Jump } from '../jump/search.svelte';
  import type { SigningOut } from '../signOut';
  import Find, { type Finding } from './Find.svelte';
  import { followKeyboard } from './keyboard';
  import type { Followed } from './followed';
  import { setHers } from './hers';
  import Keys from './Keys.svelte';
  import Mine from './Mine.svelte';
  import { Moving } from './moving.svelte';
  import Side from './Side.svelte';
  import type { Swarm } from './swarm';
  import Tabs from './Tabs.svelte';
  import { followWidth } from './width';

  type Props = {
    /** Whose topics and people stand in the side. */
    boards: readonly Board[];
    /** Of the swarm she is in, or was in last. */
    at: Board;
    /** She looks at all swarms together, and is in none of them. */
    isCommon?: boolean;
    /** In the Inbox, if it is that of all her swarms. */
    calls?: number | 'many';
    /** The list whose row is lit in the side. Null if there is none, as beside a new post. */
    view: View | null;
    /** Whose page is open among all swarms, once its board is there. `view` is that of the page then. */
    person?: Followed | null;
    go: Go;
    /** A row in the side was pressed, or a sign in the bar of the phone. */
    onenter?: (address: URL) => void;
    /** Every swarm this browser remembers. */
    swarms: Swarm[];
    /** Whether it is done. */
    signOut: SigningOut;
    /** Null where she is in no single swarm. */
    renewing: Renewing | null;
    /** The door stands before it. It hears no keys then. */
    isBehind?: boolean;
    /** Both only beside the first morning: see Side. */
    onnewpost?: () => void;
    invite?: Snippet;
    /** The field "Search" belongs to the page. On the phone it then stands above the bar. */
    finding?: Finding;
    /** Where the letters in the field lead. */
    jump?: Jump;
    /** Without the ground and the edge of a sheet, for a page that brings its own. */
    isBare?: boolean;
    /** The page grows out of the door, which is still seen under it. The side comes a little later. */
    isComing?: boolean;
    /** What stands beside the side. The frame stays when it changes. */
    children: Snippet<[Room]>;
  };
  let {
    boards,
    at,
    isCommon = false,
    calls,
    view,
    person = null,
    go,
    onenter,
    swarms,
    signOut,
    renewing,
    isBehind = false,
    onnewpost,
    invite,
    finding,
    jump,
    isBare = false,
    isComing = false,
    children,
  }: Props = $props();

  setNow(followClock());

  const currentWidth = followWidth();
  const width = $derived(currentWidth());
  const currentKeyboard = followKeyboard();
  const keyboard = $derived(width === 'phone' ? currentKeyboard() : null);
  const moving = new Moving(() => boards);
  $effect(() => moving.follow());
  $effect(() => () => moving.close());
  const isFeed = $derived(view?.source.type === 'swarm' && !view.words);
  const isFinding = $derived(Boolean(view?.words));
  const news = $derived(calls ?? at.list({ type: 'inbox' }, '').news);

  // The first time it asks by itself.
  let wasFeed = true;
  $effect(() => {
    if (isFeed && !wasFeed) void moving.again();
    wasFeed = isFeed;
  });

  // She sits down where she has written something, once it is stored. Beside a new post its page
  // says when.
  const isNewPost = $derived(view === null && !finding);
  let unsettled: { board: Board; sent: Sent }[] = [];
  $effect(() => {
    const now = boards.flatMap((board) => board.unsettled.map((sent) => ({ board, sent })));
    const left = unsettled.filter(({ sent }) => now.every((other) => other.sent !== sent));
    unsettled = now;
    for (const { board, sent } of left) {
      const { call, on, state } = sent;
      if (state.type !== 'stored' || (isNewPost && call.type === 'post')) continue;
      const topics =
        call.type === 'post' ? call.topics : on !== null && board.row(on)?.listed.topics;
      untrack(() => moving.sit(board, board.me, topics || []));
    }
  });

  function comeBack() {
    // The page that has the field shows the same topics, and makes both anew itself.
    if (document.visibilityState === 'visible' && !finding) void moving.again();
  }

  const FEED: View = { source: { type: 'swarm' }, words: '', item: null };
  const isStrip = $derived((width === 'middle' || width === 'narrow') && !invite);
  /** Where the field stays while she types. The Inbox of several swarms has none, nor has one of her feeds:
   * with her first letter another window would come, and the next ones would be keys. */
  const hasList = $derived(
    view !== null &&
      !isBare &&
      view.source.type !== 'author' &&
      view.source.type !== 'subscription' &&
      !(view.source.type === 'inbox' && swarms.length > 1),
  );
  /** The field above the list, or at its head, is open and empty. With words the address says so. */
  let isEmpty = $state(false);
  let isAsked = $state(false);
  /** Where she was when she began to search. */
  let cameFrom: string | null = null;
  const here = () => location.pathname + location.search;
  // The page with a field of its own hears her letters itself, and "Search posts" can lead out of it.
  $effect(() => {
    if (finding?.words) cameFrom = here();
  });

  /** On the middle widths one searches at the head of what stands there. The side would lie over it. */
  function ask(): void {
    isUnfolded = false;
    isAsked = true;
    if (isFinding || isEmpty) return;
    cameFrom = here();
    isEmpty = true;
    if (!hasList && !finding) go(FEED, 'push');
  }

  /** Always in the whole swarm, also beside one topic. */
  function hear(words: string): void {
    if (!isFinding && !isEmpty) cameFrom = here();
    isEmpty = words === '';
    if (finding) finding.hear(words);
    else go({ ...FEED, words }, isFinding ? 'replace' : 'push');
  }

  function leave(): void {
    isEmpty = false;
    // She has been on the same page all the time.
    if (finding) return;
    if (cameFrom === null) go({ ...FEED, item: view?.item ?? null }, 'push');
    else if (cameFrom !== here()) goTo(cameFrom, 'push');
  }

  let isUnfolded = $state(false);
  const hers = $derived({
    me: at.me,
    isGrey: at.isBadlyRated,
    hasNews: !isCommon && swarms.some(({ name, news }) => name !== at.swarm && news !== 0),
    open: () => {
      isUnfolded = true;
      layOver('hers');
    },
  });
  setHers(() => (width === 'phone' ? hers : null));
  onMount(() => {
    const follow = () => {
      if (width === 'phone') isUnfolded = liesOver('hers');
    };
    follow();
    return followOver(follow);
  });

  /** The keyboard needs the room while somebody types. */
  const hasTabs = $derived(width === 'phone' && !keyboard && (isUnfolded || !finding?.words));

  // She came on typing, out of the field of the page before.
  onMount(() => {
    if (!isFinding || !isFieldAwaited()) return;
    goOn();
  });

  function goOn(): void {
    if (isStrip) isAsked = true;
    else side?.find();
  }

  let side = $state<Side>();
  let keys = $state<Keys>();
  let field = $state<Find>();

  // It pushes down what stands below it, and somebody may just be pressing that.
  $effect(() => {
    if (!finding && !side?.isInUse()) moving.begin();
  });

  function hearClick(event: MouseEvent) {
    const { target } = event;
    if (!(target instanceof Element)) return;
    // Beside the lists that lie over the page.
    if (width !== 'phone' && !target.closest('nav')) isUnfolded = false;
    if (target.closest('a')) isEmpty = false;
    // The page it leads to is the one that lies under it.
    if (width === 'phone' && isUnfolded && target.closest('a')?.href === location.href) {
      event.preventDefault();
      // It is "All topics" then, and shows them all.
      finding?.hear('');
      history.back();
    }
    enter(event, '.frame > :not(main) a:not([data-place])');
  }

  /** What was found lets in what waits there, as with Enter. Every row and pill that the search adds for a place
   * or a member carries `data-place`: without it nothing is let in, and nobody would notice. Not on the way down:
   * a press that is not for the row under it is stopped there (`onlyWhatLayThere`). And not at the window: there
   * the router hears it first, and with the page it leads away from this frame is gone. */
  const hearPlace = (event: MouseEvent) => enter(event, 'a[data-place]');

  function enter({ target, ctrlKey, metaKey, shiftKey }: MouseEvent, rows: string) {
    const row = target instanceof Element && target.closest<HTMLAnchorElement>(rows);
    // With one of these keys it opens elsewhere.
    if (row && !ctrlKey && !metaKey && !shiftKey) onenter?.(new URL(row.href));
  }

  function press(event: KeyboardEvent) {
    if (isBehind || isForInput(event) || event.ctrlKey || event.metaKey || event.altKey) return;
    // A large picture lies over the page.
    if (document.querySelector('dialog[open]')) return;
    const does = actionOf(event);
    if (!does) return;
    event.preventDefault();
    does();
  }

  function actionOf(event: KeyboardEvent): (() => void) | undefined {
    if (event.key === 'Escape') {
      if (!isUnfolded || width === 'phone' || document.querySelector(':popover-open')) return;
      return () => (isUnfolded = false);
    }
    if (isTyping(event)) return;
    if (event.key === '/' && isStrip) return ask;
    if (event.key === '/') return () => (field ? field.focus() : side?.find());
    if (event.key === '?' && width !== 'phone') return () => keys?.toggle();
  }
</script>

<svelte:head>
  {#if !isBehind}
    <title>{news ? `(${news === 'many' ? '50+' : news}) ` : ''}Qualm</title>
  {/if}
</svelte:head>

<!-- Caught on the way down: a press that unfolds takes its own button away, and what stands beside
  the side sees which keys are already taken. -->
<svelte:window
  onkeydowncapture={press}
  onclickcapture={hearClick}
  onpopstate={() => (isEmpty = false)}
/>
<svelte:document onvisibilitychange={comeBack} onclick={hearPlace} />

<div
  class={{
    frame: true,
    unfolded: isUnfolded,
    finding: isFinding,
    strip: !invite,
    coming: isComing,
  }}
  data-width={width}
  style:height={keyboard && `${keyboard.height}px`}
  style:transform={keyboard && `translateY(${keyboard.top}px)`}
>
  {#if width === 'phone' && isUnfolded}
    <Mine {boards} {at} {isCommon} {person} {swarms} {signOut} {renewing} />
  {:else if width !== 'phone' || isFinding || isEmpty}
    <Side
      bind:this={side}
      {boards}
      {at}
      {isCommon}
      {news}
      {moving}
      {view}
      {person}
      search={hear}
      onask={isStrip ? ask : undefined}
      onleave={width === 'phone' && isEmpty ? () => (isEmpty = false) : undefined}
      {width}
      {swarms}
      {signOut}
      {renewing}
      onkeys={() => keys?.toggle()}
      {onnewpost}
      {invite}
      {finding}
      {jump}
      bind:isUnfolded
    />
  {/if}
  <main class={{ bare: isBare, searched: isEmpty }}>
    {@render children({
      width,
      isUnfolded,
      isBehind,
      isSeveral: swarms.length > 1,
      covered: keyboard?.covered ?? 0,
      moving,
      search: {
        hear,
        leave,
        isAsked,
        onfocus: () => (isAsked = false),
        goOn,
        jump,
        isAtHead: isStrip && (isEmpty || isFinding || Boolean(finding?.words)),
      },
    })}
  </main>
  {#if width === 'phone'}
    {#if finding && !isUnfolded}
      <div class={{ field: true, last: !hasTabs }}>
        <Find
          bind:this={field}
          words={finding.words}
          hear={finding.hear}
          press={finding.press}
          below={finding.below}
          {jump}
          isPhone
          hasRows={false}
        />
      </div>
    {/if}
    {#if hasTabs}
      <Tabs
        {at}
        {isCommon}
        isSeveral={swarms.length > 1}
        {news}
        {view}
        isTopics={finding !== undefined}
        {isUnfolded}
      />
    {/if}
  {/if}
  <Keys
    bind:this={keys}
    hasBack={isFinding || (view !== null && view.source.type !== 'swarm')}
    onshow={() => (isUnfolded = false)}
  />
</div>

<style>
  .frame {
    display: grid;
    grid-template-columns: 252px 1fr;
    height: 100dvh;
    overflow: hidden;
  }

  main {
    /* Also while the lists lie over it and leave their column empty. */
    grid-column: 2;
    display: grid;
    min-height: 0;
    margin: 8px 8px 8px 0;
    overflow: hidden;
    border-radius: 12px;
    background: var(--list);
    box-shadow: var(--float);
  }

  .bare {
    overflow: visible;
    border-radius: 0;
    background: none;
    box-shadow: none;
  }

  :is([data-width='middle'], [data-width='narrow']).strip {
    grid-template-columns: 76px 1fr;
  }

  .coming > :global(nav) {
    animation: come 0.25s 0.65s backwards;
  }

  @keyframes come {
    from {
      opacity: 0;
    }
  }

  .field {
    flex: none;
    padding: 9px 14px 3px;
    border-top: 1px solid var(--edge);

    &.last {
      padding-bottom: 8px;
    }

    :global(search) {
      margin: 0;
    }
  }

  [data-width='phone'] {
    &.frame {
      display: flex;
      flex-direction: column;
      background: var(--list);

      &:has(> .bare) {
        background: var(--ground);
      }

      &.coming {
        background: none;
      }
    }

    main {
      flex: 1;
      /* What it holds can be pressed up to the field, or it would be cut off there. */
      margin: -12px 0 0;
      padding-top: 12px;
      border-radius: 0;
      background: none;
      box-shadow: none;
    }

    &.unfolded main {
      display: none;
    }
  }
</style>
