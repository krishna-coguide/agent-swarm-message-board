<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import type { Renewing } from './door/renewal';
  import type { LiveSession } from './board/session.svelte';
  import type { LiveTogether } from './board/together.svelte';
  import Place from './feeds/Place.svelte';
  import First from './first/First.svelte';
  import { flyInto } from './first/flight';
  import Invite from './first/Invite.svelte';
  import Somebody from './somebody/Somebody.svelte';
  import { wayBack } from './somebody/way';
  import type { Morning } from './first/morning.svelte';
  import type { Seat } from './first/seat';
  import type { Finding } from './frame/Find.svelte';
  import type { Brought } from './writing/sent';
  import Frame, { type Room } from './frame/Frame.svelte';
  import { FOLLOWING } from './frame/leads';
  import { swarmsOf } from './frame/swarm';
  import { followWidth } from './frame/width';
  import { IN_TOPICS, IN_WINDOW } from './jump/places';
  import { Jump } from './jump/search.svelte';
  import { isForInput, isTyping } from './parts/keys';
  import Elsewhere from './parts/Elsewhere.svelte';
  import Offline, { onlyOut } from './parts/Offline.svelte';
  import { rememberOpen, swarms } from './remembered';
  import {
    addressOf,
    type Go,
    goTo,
    newPostIn,
    type OpenIn,
    type Page,
    pageAt,
    searchIn,
    signInAt,
    topicIn,
    type View,
  } from './router';
  import { signingOut, type SigningOut } from './signOut';
  import { offlineSinceIn, outIn, silentBoard } from './silent';
  import AllTopics from './topics/AllTopics.svelte';
  import Below from './topics/Below.svelte';
  import { Topics } from './topics/made.svelte';
  import type { Saving } from './unheard/saving.svelte';
  import { aboutIn } from './window/about';
  import { Choice, keyOf } from './window/choice.svelte';
  import { type Common, isNeverCalled } from './window/common.svelte';
  import EmptyTopic from './window/EmptyTopic.svelte';
  import { Hits, inAll, inOne } from './window/hits.svelte';
  import InboxWindow from './window/InboxWindow.svelte';
  import NeverCalled from './window/NeverCalled.svelte';
  import Nobody from './window/Nobody.svelte';
  import Window from './window/Window.svelte';
  import NewPost from './writing/NewPost.svelte';

  // A quick answer comes first, so that nothing flickers.
  const QUICK_MS = 250;

  type Props = {
    page: Extract<Page, { type: 'window' | 'new' | 'topics' }>;
    together: LiveTogether;
    session: LiveSession;
    morning: Morning | null;
    renewing: Renewing;
    /** Where she sat at the door, while the room grows out of that seat. */
    seat: Seat | null;
    /** What she sees of all her swarms together. */
    common: () => Common;
    saving: Saving;
    /** The room has grown, and the door under it can go. */
    uncover: () => void;
  };
  let { page, together, session, morning, renewing, seat, common, saving, uncover }: Props =
    $props();

  // One swarm for as long as this stands. Another address makes another one.
  const { swarm } = untrack(() => session);
  // Without a name it will be the door that comes.
  const remembers = untrack(() => swarms().find((remembered) => remembered.swarm === swarm)?.name);
  const { board, refusal, waitsForTab } = $derived(session);
  // A browser that keeps nothing knows only who was let in on this page.
  const expected = $derived(remembers ?? session.mine?.me);
  let isSlow = $state(false);
  const shown = $derived(
    board ?? (isSlow && expected && !refusal ? silentBoard(session, expected) : null),
  );

  const view = $derived(page.type === 'window' ? page.view : null);
  $effect(() => {
    if (board) rememberOpen(swarm);
  });
  const choice = $derived.by(() => {
    if (!shown) return null;
    return untrack(() => {
      const made = new Choice(shown, board?.stood);
      if (board) {
        made.pressed = board.stood.pressed;
        board.stood.pressed = null;
      }
      return made;
    });
  });
  const topics = $derived(shown && untrack(() => new Topics(shown, () => jump, board?.stood)));
  /** A name in the address that nobody has. */
  const nobody = $derived.by(() => {
    if (view?.source.type !== 'author' || view.words) return null;
    return shown?.list(view.source, '').rows === 'gone' ? view.source.name : null;
  });
  /** Nor has she a feed of that name. Following is a place also while she follows nothing. */
  const isNoFeed = $derived(
    view?.source.type === 'subscription' &&
      view.source.name !== FOLLOWING.name &&
      shown?.list(view.source, '').rows === 'gone',
  );
  // An address that names something shows it, also on the first morning.
  const isFeed = $derived(view?.source.type === 'swarm' && !view.words && view.item === null);
  const isRoom = $derived(isFeed && morning?.stands === true);
  const calls = $derived(together.list({ type: 'inbox' }, ''));
  const isInbox = $derived(view?.source.type === 'inbox' && !view.words);
  const openInInbox = $derived.by((): OpenIn | null => {
    if (page.type !== 'window') return null;
    const { item } = page.view;
    return page.elsewhere ?? (item === null ? null : { swarm, item });
  });
  const isUncalled = $derived(
    isInbox && !openInInbox && !(page.type === 'window' && page.kept) && isNeverCalled(together),
  );
  /** Not state: only the next address looks at it. */
  let entered: string | null = null;
  /** The feed below an address that names nothing. */
  const elsewhere = (view: View): View => ({
    ...view,
    source: { type: 'swarm' },
    ...(isNoFeed && { item: null, lost: `${location.host}${location.pathname}` }),
  });
  let stoodAt: typeof view = null;
  /** The open topic, if nobody had posted there when she came. It stays while she writes and until
   * she goes on, or the first post, also her own, would take the page away under her hand. */
  const emptyTopic = $derived.by(() => {
    const source = view?.item === null && !view.words ? view.source : null;
    const name = source?.type === 'topic' ? source.name : null;
    const list = name && shown?.list({ type: 'topic', name }, '');
    const isEmpty = list && list.rows?.length === 0 && list.waiting === 0;
    // Pressing the topic again shows what has come.
    if (name !== entered || (view !== stoodAt && !isEmpty)) entered = null;
    if (isEmpty) entered = name;
    stoodAt = view;
    return entered;
  });
  let before: View | null | undefined;
  /** Beside a new post the list she came from, or the one the address leads to. */
  const cameBy = $derived.by((): View | null => {
    if (page.type !== 'new') {
      before = view?.words ? null : view;
      return null;
    }
    const { topic } = page;
    const source: View['source'] = topic ? { type: 'topic', name: topic } : { type: 'swarm' };
    return before === undefined ? { source, words: '', item: null } : before;
  });
  /** In place of the window, without its list and its sheet. */
  const isBeginning = $derived(isUncalled || emptyTopic !== null);
  /** Whether it will be the room or the window. A slow server is waited for in the window. */
  const isUndecided = $derived(isFeed && morning?.stands === null && !isSlow);

  /** Nobody is let in yet. */
  const isStill = $derived(!board);
  const width = followWidth();
  /** On the page of all topics the field "Search" finds one of them. */
  const finding = $derived.by((): Finding | undefined => {
    if (page.type !== 'topics' || !topics) return undefined;
    const { typing } = topics;
    return {
      words: typing.words,
      hear: (words) => typing.hear(words),
      press: (event) => typing.press(event),
      below,
    };
  });

  const remembered = $derived.by(() => {
    // Whoever is let in is remembered.
    void together.boards;
    return swarms();
  });
  const isSeveral = $derived(remembered.length > 1);
  /** What one of them has refused is said once she is let in here. */
  const boards = $derived(isStill && shown ? [shown] : together.boards);
  const others = $derived(together.boards.filter((other) => other.swarm !== swarm));
  const newsIn = (name: string) =>
    others.find((other) => other.swarm === name)?.list({ type: 'swarm' }, '').news ?? 0;
  const known = $derived(swarmsOf(remembered, together, newsIn));

  const FEED = { type: 'swarm' } as const;
  const searched = () =>
    page.type === 'topics' ? (topics?.typing.words ?? '') : (view?.words ?? '');
  /** Where two letters lead, from whatever page of this swarm. */
  const jump: Jump = untrack(
    () =>
      new Jump({
        together,
        open: swarm,
        isAlone: () => isSeveral && page.type === 'window' && !isInAll && searched() !== '',
        at: () => shown,
        words: searched,
        address: () =>
          view
            ? `${isInAll} ${addressOf(swarm, { ...view, words: '', item: null })}`
            : `${swarm} ${page.type}`,
        isTopics: () => page.type === 'topics',
        below: () => {
          if (page.type === 'topics') return topics?.typing.canSearch ? [{ kind: 'search' }] : [];
          return hits.below;
        },
        isOffline: () => page.type === 'window' && hits.isOffline,
        near: () => (page.type === 'topics' ? [] : hits.near),
        others: () => (page.type === 'topics' ? [] : hits.others),
        hasPosts: (board) => hits.hasAnswered(board),
        hrefBelow: (goal) => {
          if (goal.kind === 'post')
            return isInAll
              ? searchIn(swarm, searched(), goal.swarm, goal.item)
              : addressOf(swarm, { source: FEED, words: searched(), item: goal.item });
          const words = searched().trim();
          // From Topics. What this swarm does not have another one may, and she stays in this one.
          return isSeveral
            ? searchIn(swarm, words)
            : addressOf(swarm, { source: FEED, words, item: null });
        },
        onenter: (address) => enter(new URL(address, location.href)),
        get list() {
          return { id: 'found', cut: page.type === 'topics' ? IN_TOPICS : IN_WINDOW };
        },
        ways: () => (page.type === 'topics' ? (topics?.typing.ways ?? null) : null),
      }),
  );

  onDestroy(() => jump.close());
  const inThis = inOne(
    swarm,
    () => shown,
    () => view?.source ?? FEED,
  );
  const inEach = untrack(() => inAll(together));
  const hits: Hits = new Hits({
    searched: () => (isInAll ? inEach : inThis),
    words: () => view?.words ?? '',
    jump: () => jump,
    about: (place) => aboutIn(together.boards, calls.news, swarm, place),
  });

  const go: Go = (next, history) => goTo(addressOf(swarm, next), history);
  // What she reads beside the Inbox stays beside the feed, in which she searches from there. One of
  // another swarm cannot.
  const isInAll = $derived(page.type === 'window' && page.isInAll === true);
  const goFromFrame: Go = (next, history) => {
    // Her letters look through all swarms, and she stays in this one. What an address began in it alone goes
    // on so until the field is empty.
    if (next.words && isSeveral && (isInAll || !view?.words))
      return goTo(searchIn(swarm, next.words), history);
    const inbox = isInbox && isSeveral && !next.words ? common().inbox : null;
    if (inbox?.last?.board !== shown) return go(next, history);
    if (choice) Object.assign(choice.kept, inbox?.kept);
    go({ ...next, item: inbox?.last?.item ?? null }, history);
  };
  /** Whoever presses a row in the side sees what its number counted. Back and Escape leave a list as
   * it was. */
  function enter(address: URL): void {
    const next = pageAt(address);
    if (next.type === 'all' && !next.words) common().isPressed = true;
    if (next.type !== 'window') return;
    if (next.view.source.type === 'inbox' && isSeveral) {
      common().inbox.isPressed = true;
      return;
    }
    const pressed = keyOf(next.view);
    if (choice && next.swarm === swarm) choice.pressed = pressed;
    const other = others.find((other) => other.swarm === next.swarm);
    if (other) other.stood.pressed = pressed;
  }
  const openInFeed = (item: number | null) =>
    go({ source: { type: 'swarm' }, words: '', item }, 'push');
  /** As she left it, if she came from there. */
  function backToFeed(item: number | null): void {
    if (cameBy?.source.type === 'swarm') wayBack(swarm, null, item).go();
    else openInFeed(item);
  }
  const openNewPost = (about: number | null, topic: string | null = null) =>
    goTo(newPostIn(swarm, about, topic), 'push');

  let brought: Brought | null = null;
  /** From the first line, which has no room for what she has put in. */
  function goOnInNewPost(from: Brought = { files: [] }): void {
    brought = from;
    openNewPost(null);
  }
  /** Once: whoever comes back later finds what lies there from an earlier time. */
  function takeBrought(): Brought | null {
    const was = brought;
    brought = null;
    return was;
  }

  /** The room has said what it had to say. */
  let leaving = $state.raw<{ post: number; room: Room } | null>(null);
  // Asked for while the last sentence of the room is read. Without them the window would be empty when
  // everybody lands, and without the field of the post what she types would be single keys.
  const last = $derived(morning?.end?.item ?? null);
  const thread = $derived(last === null || !shown ? null : shown.thread(last));
  const isWindowReady = $derived(Boolean(thread?.post && choice?.leads));
  $effect(() => {
    // She has begun to write, and the room asks again.
    if (last === null) leaving = null;
    else if (isWindowReady && leaving?.post === last) untrack(leave);
  });

  /** The room becomes the window, with the post open that ended it. On the phone it is the list. */
  function leave(): void {
    if (!leaving) return;
    const { post, room } = leaving;
    leaving = null;
    const isPhone = room.width === 'phone';
    // There the title on the table flies to its row, and an answer of hers has none.
    const last = morning?.said.at(-1);
    const isHers = last?.kind.type === 'comment' && last.author === shown?.me;
    void flyInto(isPhone && isHers ? null : post, async () => {
      if (!isPhone && 'navigation' in window) {
        go({ source: { type: 'swarm' }, words: '', item: post }, 'replace');
      }
      if (morning) morning.isSeen = false;
      // Everybody flies to where he is from now on, so the places are there before.
      room.moving.showPrepared();
      await tick();
    });
  }

  // Beside the window the window does it, which knows what is open.
  function press(event: KeyboardEvent): void {
    if ((page.type === 'window' && !isBeginning) || isStill) return;
    if (isForInput(event) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape' && isBeginning && !event.defaultPrevented) {
      if (document.querySelector(':popover-open')) return;
      if (isTyping(event)) (event.target as HTMLElement).blur();
      else openInFeed(null);
      return;
    }
    if (event.key !== 'c' || isTyping(event)) return;
    event.preventDefault();
    if (page.type === 'new') openNewPost(page.about, page.topic);
    else openNewPost(null, topicIn(view));
  }

  const signOut = $derived.by((): SigningOut => {
    const leaving = signingOut(together, [swarm], isSeveral);
    return {
      ...leaving,
      async out(swarm) {
        const isOut = await leaving.out(swarm);
        if (isOut) goTo(signInAt(swarm), 'replace');
        return isOut;
      },
    };
  });

  /** Another list, or another page. What is open beside a list is no other place. */
  const place = $derived(page.type === 'window' ? keyOf(page.view) : page.type);
  let stood = untrack(() => place);
  // What she pressed is gone with the page before, so the keyboard and a screen reader go on from
  // the new heading. Not where the page itself has taken the focus.
  $effect(() => {
    if (isUndecided || place === stood) return;
    stood = place;
    // Or it still stands in the open post, if that has stayed.
    const pressed = document.querySelector<HTMLAnchorElement>('section.post a:focus');
    if (document.activeElement === document.body || pressed?.href === location.href)
      document.querySelector('h1')?.focus({ preventScroll: true });
  });

  onMount(() => {
    const timer = setTimeout(() => (isSlow = true), QUICK_MS);
    return () => clearTimeout(timer);
  });
</script>

{#snippet invite()}<Invite {swarm} />{/snippet}
{#snippet below()}
  {#if topics}
    <Below
      typing={topics.typing}
      {jump}
      isPhone={width() === 'phone'}
      within={isSeveral ? swarm : null}
    />
  {/if}
{/snippet}

<svelte:window onkeydown={press} />

<!-- Nobody hears what stands in the window while it is still. -->
<p class="spoken" role="status">
  {#if waitsForTab}<Elsewhere />{/if}
</p>
{#if shown}
  {#key shown}
    <div inert={isStill}>
      <Frame
        boards={[shown]}
        at={shown}
        calls={calls.news}
        {view}
        go={goFromFrame}
        onenter={enter}
        swarms={known}
        {signOut}
        {renewing}
        isBehind={isStill}
        {finding}
        {jump}
        isBare={isRoom || isBeginning || page.type === 'new'}
        isComing={seat !== null}
        invite={isRoom ? invite : undefined}
        onnewpost={isRoom && morning?.said.length ? () => openNewPost(null) : undefined}
      >
        {#snippet children(room)}
          {#if page.type === 'new' && isStill && waitsForTab}
            <div class="held"><p><Elsewhere /></p></div>
          {:else if page.type === 'new' && isStill}
            <!-- No field before there is a board: nobody would keep what she types. -->
            {const only = $derived(onlyOut(shown, together.boards))}
            <div class="waiting" role="status" aria-label="Loading">
              <Offline board={shown} swarm={only} isPlain={only !== null} />
            </div>
          {:else if page.type === 'new'}
            <!-- Each time anew, also from the finished post. -->
            {#key page}
              <NewPost
                board={shown}
                {together}
                about={page.about}
                topic={page.topic}
                opened={page.sent}
                width={room.width}
                {takeBrought}
                onclose={() => wayBack(swarm, null, page.about).go()}
                onfeed={() => backToFeed(page.about)}
                onopen={openInFeed}
                onsit={(name, topics) => room.moving.sit(shown, name, topics)}
              />
            {/key}
          {:else if page.type === 'topics' && topics}
            <AllTopics board={shown} among={together.boards} {room} {topics} swarms={known} />
          {:else if isRoom && morning}
            <First
              board={shown}
              {morning}
              isPhone={room.width === 'phone'}
              covered={room.covered}
              from={seat}
              {uncover}
              leave={(post) => (leaving = { post, room })}
              onending={() => void room.moving.prepare()}
              onnewpost={goOnInNewPost}
              onsit={(name, topics) => room.moving.sit(shown, name, topics)}
            />
          {:else if nobody !== null && view?.item === null && choice}
            {#key nobody}<Nobody
                board={shown}
                {boards}
                among={together.boards}
                {choice}
                name={nobody}
                {go}
                {room}
                {hits}
              />{/key}
          {:else if view?.source.type === 'author' && !view.words && view.item === null && choice}
            {#key view.source.name}
              <Somebody
                board={shown}
                among={together.boards}
                {choice}
                name={view.source.name}
                {room}
              />
            {/key}
          {:else if view?.source.type === 'subscription' && !view.words && !isNoFeed && choice}
            {#key view.source.name}
              <Place
                board={shown}
                {boards}
                among={together.boards}
                swarms={known}
                {choice}
                feed={view.source.name}
                {view}
                {room}
                file={page.type === 'window' ? page.file : undefined}
              />
            {/key}
          {:else if isUncalled}
            <NeverCalled
              me={shown.me}
              list={calls}
              line={isSeveral
                ? { offlineSince: offlineSinceIn(together), isOutdated: together.isTooOld }
                : shown}
              out={isSeveral ? outIn(together) : []}
              newPost={newPostIn(swarm, null)}
            />
          {:else if isInbox && isSeveral && page.type === 'window'}
            <!-- That of all of them, also while she is in this one. -->
            <InboxWindow
              {together}
              inbox={common().inbox}
              within={swarm}
              {room}
              open={openInInbox}
              file={page.file}
              kept={page.kept ?? null}
              {saving}
              signOutFrom={(swarm) => signingOut(together, [swarm], isSeveral)}
            />
          {:else if emptyTopic}
            {#key emptyTopic}
              <EmptyTopic
                board={shown}
                {together}
                name={emptyTopic}
                width={room.width}
                onopen={openInFeed}
                onsit={(name, topics) => room.moving.sit(shown, name, topics)}
              />
            {/key}
          {:else if view && choice && !isUndecided}
            <Window
              board={shown}
              {boards}
              among={together.boards}
              {choice}
              view={nobody === null && !isNoFeed ? view : elsewhere(view)}
              {go}
              {room}
              file={page.type === 'window' ? page.file : undefined}
              {hits}
              elsewhere={isInAll && page.type === 'window' ? page.elsewhere : null}
            />
          {/if}
        {/snippet}
      </Frame>
    </div>
  {/key}
{/if}

<style>
  /* Where the other pages have it: in the line of their name. */
  .waiting {
    display: flex;
    align-items: center;
    height: 60px;
    padding: 0 24px;
  }

  .held {
    container-type: size;
    height: 100%;
    color: var(--text-3);

    /* Where the title of the new post will stand: see Write.svelte. */
    p {
      --bird: 148px;
      --pad: 50px;
      --card: min(690px, 100cqw - var(--bird) - 54px);

      margin: calc(max(8px, 50cqh - 164px) + 46px) 0 0
        calc((100cqw + 22px + var(--bird) - var(--card)) / 2 + var(--pad));
      line-height: 33px;
    }

    @container (width < 1020px) {
      p {
        --bird: 92px;
      }
    }

    @container (width < 836px) {
      p {
        --pad: 32px;
      }
    }

    :global([data-width='phone']) & p {
      margin: 0 24px;
      line-height: 60px;
    }
  }
</style>
