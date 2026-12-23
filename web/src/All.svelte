<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import type { Board } from './board/board';
  import type { LiveTogether } from './board/together.svelte';
  import Entry from './Entry.svelte';
  import Frame from './frame/Frame.svelte';
  import { type Followed, followsNothing } from './frame/followed';
  import { swarmsOf } from './frame/swarm';
  import { IN_WINDOW } from './jump/places';
  import { Jump } from './jump/search.svelte';
  import Leaving from './Leaving.svelte';
  import { setCommon } from './parts/common';
  import { isForInput, isTyping } from './parts/keys';
  import { isMarked, type Remembered, swarms } from './remembered';
  import {
    besideAll,
    type Go,
    goTo,
    newPostAmong,
    type Page,
    pageAt,
    putInPlace,
    signInAt,
    type View,
  } from './router';
  import { signingOut, type SigningOut } from './signOut';
  import { offlineSinceIn, outIn, silentBoard } from './silent';
  import Among from './somebody/Among.svelte';
  import type { Saving } from './unheard/saving.svelte';
  import { aboutIn } from './window/about';
  import AllWindow from './window/AllWindow.svelte';
  import { keyOf } from './window/choice.svelte';
  import { type Common, isNeverCalled } from './window/common.svelte';
  import { Hits, inAll } from './window/hits.svelte';
  import InboxWindow from './window/InboxWindow.svelte';
  import NeverCalled from './window/NeverCalled.svelte';
  import AllNew from './writing/AllNew.svelte';

  type Props = {
    page: Extract<Page, { type: 'all' | 'newAmong' | 'person' }>;
    together: LiveTogether;
    common: Common;
    saving: Saving;
    /** The swarm she was in last on this page. */
    last: string | null;
  };
  let { page, together, common, saving, last }: Props = $props();

  setCommon();

  const FEED: View = { source: { type: 'swarm' }, words: '', item: null };

  const remembered = $derived.by(() => {
    // One that lets her in no more goes from the second when another tab signs out of it.
    // And a new post's sheet begins anew with the bird of whoever is in by then.
    void [together.boards, together.silent, together.draft.sheet];
    return swarms();
  });
  const { boards } = $derived(together);

  /** Who may have lost the only copy of a password. The page does not wait for the answer. */
  const marked = untrack(() => swarms().filter((who) => isMarked(who, 'unsaved')));
  let isAnswered = $state(false);
  let asked = $state.raw<Remembered | null>(null);
  $effect.pre(() => {
    if (page.type !== 'all' || isAnswered || asked) return;
    // The door would come in place of what she is writing. It asks when she is here the next time.
    void boards;
    if (document.activeElement?.matches('input, textarea')) return;
    const isIn = ({ swarm, name }: Remembered) =>
      boards.some((board) => board.swarm === swarm && board.me === name);
    asked = marked.find((who) => isIn(who) && isMarked(who, 'unsaved')) ?? null;
  });
  function goOn(): void {
    isAnswered = true;
    asked = null;
  }
  $effect(() => {
    // Each page asks anew: another tab may have signed somebody else in.
    void page.type;
    if (!asked) together.standAt(null);
  });

  /** Her name at the foot of the side is the one in the swarm she was in last. */
  const at = $derived.by((): Board | null => {
    const board = boards.find(({ swarm }) => swarm === last) ?? boards[0];
    if (board) return board;
    const who = remembered.find(({ swarm }) => swarm === last) ?? remembered[0];
    const nobody = { offlineSince: null, waitsForTab: false };
    return who ? silentBoard({ swarm: who.swarm, ...nobody }, who.name) : null;
  });
  /** As the browser remembers it: while the page loads `at` is whoever is let in first. */
  const me = $derived(remembered.find(({ swarm }) => swarm === last)?.name ?? at?.me ?? '');
  const boardOf = (swarm: string) => boards.find((board) => board.swarm === swarm);
  const newsIn = (swarm: string) => boardOf(swarm)?.list(FEED.source, '').news ?? 0;
  const known = $derived(swarmsOf(remembered, together, newsIn));

  const isInbox = $derived(page.type === 'all' && page.list === 'inbox');
  const isBeginning = $derived(
    isInbox && page.type === 'all' && !page.open && !page.kept && isNeverCalled(together),
  );
  const calls = $derived(together.list({ type: 'inbox' }, ''));
  const view = $derived.by((): View | null => {
    if (page.type === 'person') return { ...FEED, source: { type: 'author', name: page.name } };
    if (page.type !== 'all') return null;
    return isInbox ? { ...FEED, source: { type: 'inbox' } } : { ...FEED, words: page.words };
  });
  // What she reads beside the Inbox stays beside the feed, in which she searches from there.
  const go: Go = ({ words }, history) => {
    const { last } = common.inbox;
    const isKept = isInbox && !words && boards.some((board) => board === last?.board);
    goTo(isKept && last ? besideAll('', last.board.swarm, last.item) : besideAll(words), history);
  };
  /** Whoever presses a row in the side sees what its number counted. */
  function enter(address: URL): void {
    const next = pageAt(address);
    if (next.type === 'all') (next.list === 'inbox' ? common.inbox : common).isPressed = true;
    if (next.type !== 'window' && next.type !== 'person') return;
    const board = boardOf(next.swarm);
    if (!board) return;
    const his = (name: string): View => ({ ...FEED, source: { type: 'author', name } });
    board.stood.pressed = keyOf(next.type === 'person' ? his(next.name) : next.view);
  }

  const signOutFrom = (leaving: string[]): SigningOut =>
    signingOut(together, leaving, remembered.length > 1);
  const signOut = $derived(signOutFrom(remembered.map(({ swarm }) => swarm)));

  const searched = () => (page.type === 'all' ? page.words : '');
  /** Where two letters lead while she is in none of them. */
  const jump = untrack(
    () =>
      new Jump({
        together,
        open: null,
        at: () => at,
        words: searched,
        address: () => (page.type === 'all' ? page.list : page.type),
        isTopics: () => false,
        below: () => hits.below,
        isOffline: () => hits.isOffline,
        near: () => hits.near,
        others: () => hits.others,
        hasPosts: (board) => hits.hasAnswered(board),
        list: { id: 'found', cut: IN_WINDOW },
        onenter: (address) => enter(new URL(address, location.href)),
        hrefBelow: (goal) => {
          if (goal.kind === 'search') return besideAll(searched());
          return besideAll(searched(), goal.swarm, goal.item);
        },
      }),
  );

  onDestroy(() => jump.close());
  const inEach = untrack(() => inAll(together));
  const hits: Hits = new Hits({
    searched: () => inEach,
    words: searched,
    jump: () => jump,
    about: (place) => aboutIn(together.boards, calls.news, null, place),
  });

  /** Also while his swarm does not answer: whoever has his name in another one is not him. */
  const person = $derived.by((): Followed | null => {
    if (page.type !== 'person') return null;
    const { swarm, name } = page;
    const nobody = { swarm, offlineSince: null, waitsForTab: false };
    return { board: boardOf(swarm) ?? silentBoard(nobody, ''), source: { type: 'author', name } };
  });

  /** Whoever a swarm lets in no more, or has signed out of it in another tab, sees nothing of it. */
  const isShutOut = $derived.by(() => {
    if (page.type !== 'person') return false;
    const { swarm } = page;
    const silent = together.silent.find((one) => one.swarm === swarm);
    return silent?.silence.type === 'refused' || !remembered.some((who) => who.swarm === swarm);
  });
  // Not state: only what follows looks at them.
  let hisBoard: Board | null = null;
  let isGoing = false;
  $effect(() => {
    if (page.type !== 'person') {
      isGoing = false;
      return;
    }
    const { swarm, item } = page;
    hisBoard = boardOf(swarm) ?? (hisBoard?.swarm === swarm ? hisBoard : null);
    // Without any swarm left her way leads to the door, below.
    if (!isShutOut || isGoing || remembered.length === 0) return;
    isGoing = true;
    // Then nothing opens there by itself, nor what was open before a search: her next letters would vote
    // on it.
    if (hisBoard) {
      common.search(false);
      common.last = item === null ? null : { board: hisBoard, item };
    }
    void putInPlace(besideAll(''), swarm);
  });

  const isWriting = $derived(page.type === 'newAmong');
  /** Another person is another page, and each of his sentences is not. */
  const standing = $derived(page.type === 'person' ? `${page.swarm} ${page.name}` : isWriting);
  let stood = untrack(() => standing);
  // As in Swarm: what she pressed is gone with the page before.
  $effect(() => {
    if (standing === stood) return;
    stood = standing;
    if (document.activeElement === document.body)
      document.querySelector('h1')?.focus({ preventScroll: true });
  });

  // Beside the window the window does it. Here nothing is open.
  function press(event: KeyboardEvent): void {
    // The door may stand before it.
    if (!isBeginning || asked || event.defaultPrevented) return;
    if (isForInput(event) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape' && !document.querySelector(':popover-open')) {
      if (isTyping(event)) (event.target as HTMLElement).blur();
      else goTo(besideAll(''), 'push');
    } else if (event.key === 'c' && !isTyping(event)) {
      event.preventDefault();
      goTo(newPostAmong(null), 'push');
    }
  }

  // She stays as long as there is one left, also if another tab signs out.
  let left = '';
  $effect(() => {
    const [one] = remembered;
    if (one) left = one.swarm;
    else goTo(signInAt(left), 'replace');
  });
</script>

<svelte:window onkeydown={press} />

{#if asked}
  <Entry
    page={{ type: 'door', swarm: asked.swarm }}
    {together}
    common={() => common}
    {saving}
    onfound={() => {}}
    onanswered={goOn}
  />
{:else if at}
  <Frame
    {boards}
    {at}
    isCommon
    {view}
    {person}
    calls={calls.news}
    isBare={isWriting || isBeginning}
    {go}
    onenter={enter}
    swarms={known}
    {signOut}
    renewing={null}
    {jump}
  >
    {#snippet children(room)}
      {#if page.type === 'newAmong'}
        <!-- Each time anew, also from the finished post. -->
        {#key page}
          <AllNew {together} {me} {room} open={page.open} sent={page.sent} />
        {/key}
      {:else if page.type === 'person'}
        {#if !isShutOut}
          {#key standing}<Among {page} {together} {room} {hits} />{/key}
        {/if}
      {:else if isBeginning}
        <NeverCalled
          me={at.me}
          list={calls}
          line={{ offlineSince: offlineSinceIn(together), isOutdated: together.isTooOld }}
          out={outIn(together)}
          newPost={newPostAmong(null)}
        />
      {:else if isInbox}
        <InboxWindow
          {together}
          inbox={common.inbox}
          within={null}
          {room}
          open={page.open}
          file={page.file}
          kept={page.kept}
          {saving}
          signOutFrom={(swarm) => signOutFrom([swarm])}
        />
      {:else}
        <AllWindow
          {together}
          {common}
          {hits}
          {room}
          words={page.words}
          open={page.open}
          file={page.file}
          kept={page.kept}
          {saving}
          signOutFrom={(swarm) => signOutFrom([swarm])}
          firstFeedIn={followsNothing(boards, remembered.length) ? at.swarm : null}
        />
      {/if}
    {/snippet}
  </Frame>
  <Leaving {together} isTooOld={together.isTooOld} />
{/if}
