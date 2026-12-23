<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board } from '../board/board';
  import type { Room } from '../frame/Frame.svelte';
  import { getAddressOf, isCommon } from '../parts/common';
  import {
    type Go,
    newPostAmong,
    newPostIn,
    type OpenIn,
    searchIn,
    topicIn,
    type View,
  } from '../router';
  import { besideSearch } from './besideSearch';
  import { type Choice, keyOf, rowsOf } from './choice.svelte';
  import Columns from './Columns.svelte';
  import { othersSince } from './common.svelte';
  import { isSame, type Placed } from './gathered.svelte';
  import type { Hits } from './hits.svelte';
  import List, { nameIn } from './List.svelte';

  // Not spread: then everything that reads the board would run again with each change of the room.
  type Props = {
    board: Board;
    /** Of all her swarms: what one of them has refused is said wherever she is. */
    boards: readonly Board[];
    /** The same, also before this one has let her in: whether only this one can't be reached. */
    among: readonly Board[];
    choice: Choice;
    view: View;
    go: Go;
    room: Room;
    /** Which file of the open item is read in its place, from 1. */
    file?: number;
    /** She came for a name that nobody has. */
    nobody?: string;
    /** What the letters in the field find. */
    hits: Hits;
    /** What the address names in another swarm. */
    elsewhere?: OpenIn | null;
  };
  let {
    board,
    boards,
    among,
    choice,
    view,
    go,
    room,
    file,
    nobody,
    hits,
    elsewhere = null,
  }: Props = $props();
  const { width, moving } = $derived(room);
  /** Somebody's sentences, read from among several swarms. */
  const isAmong = isCommon();
  const addressOf = getAddressOf();
  let columns = $state<Columns>();
  let listed = $state<List>();

  const FEED = { type: 'swarm' } as const;
  const { jump, searched } = $derived(hits);
  const list = $derived(board.list(view.source, view.words));
  const isFeed = $derived(view.source.type === 'swarm' && !view.words);
  const isInbox = $derived(view.source.type === 'inbox' && !view.words);
  // Whoever presses a row in the side has seen its number, and comes for what is new. Before the
  // first one is chosen below.
  $effect.pre(() => {
    if (choice.pressed !== keyOf(view)) return;
    untrack(letIn);
    choice.pressed = null;
  });
  $effect.pre(() => choice.search(view.words !== ''));
  const isListed = $derived((isFeed ? choice.leads : list.rows) !== null);

  const firstInFeed = $derived.by(() => {
    const { leads } = choice;
    if (!leads) return null;
    const [newest] = untrack(() => rowsOf(board.list(FEED, '')));
    return leads.forYou[0] ?? leads.agreed[0] ?? newest?.listed.item ?? null;
  });

  // Without an item in the address the open post stays if it is in the list, else its first one
  // opens. In the Inbox the newest of what is new opens in any case: for that she came. Beside an
  // empty list what is open stays, or the feed's first one opens. Decided once for each list: new
  // rows never change what is being read.
  const first = $derived.by(() => {
    const shown = list;
    if (view.words) return null;
    // Neither does a list that comes while she answers: her next letters would vote on another post.
    if (choice.lastOpen !== null && document.activeElement?.closest('.post form'))
      return choice.lastOpen;
    // What is open stays until it is known. Beside the Inbox it would count as read.
    if (!isListed) return isInbox ? null : choice.lastOpen;
    const chosen = untrack(() => {
      const rows = rowsOf(shown);
      const numbers = rows.map(({ listed }) => listed.item);
      const { lastOpen } = choice;
      const call = isInbox && rows.find((row) => shown.isNew(row));
      if (call) return call.listed.item;
      const isEmpty = !isFeed && !rows.length;
      if (lastOpen !== null && (isEmpty || numbers.includes(lastOpen))) return lastOpen;
      return isFeed || isEmpty ? 'feed' : (numbers[0] ?? null);
    });
    // Asked for only where it is needed: when it comes late all of this is chosen anew, and beside the
    // Inbox the next call would open, for the first has been read by then.
    return chosen === 'feed' ? firstInFeed : chosen;
  });
  // Beside an address that leads nowhere she would take it for what was meant.
  const isNowhere = $derived(Boolean(view.lost || nobody));
  const here = (item: number | null): Placed | null => (item === null ? null : { board, item });
  const open = $derived.by((): Placed | null => {
    if (elsewhere) {
      const other = searched.boards.find(({ swarm }) => swarm === elsewhere.swarm);
      return other ? { board: other, item: elsewhere.item } : null;
    }
    if (view.item !== null) return here(view.item);
    if (width === 'phone' || isNowhere) return null;
    if (!view.words) return here(first);
    // In the search of this one alone nothing of another one lies open, but what lay open here last.
    const isElsewhere = !searched.isInAll && choice.placed?.board !== board;
    const last = (isElsewhere ? null : choice.placed) ?? here(choice.lastOpen);
    // Looked at with any letters, or it would be let go for a moment and asked for again before the posts.
    const inFeed = here(firstInFeed);
    const left = jump.asksPosts
      ? besideSearch(searched, view.words, {
          last,
          before: here(choice.beforeSearch),
          inFeed,
        })
      : last;
    return left && searched.boards.includes(left.board) ? left : null;
  });
  const own = $derived(open?.board === board ? open.item : null);
  $effect(() => {
    if (view.words && open && !isSame(open, choice.placed)) choice.placed = open;
    if (own !== null) choice.lastOpen = own;
  });

  const hrefOf = (swarm: string, item: number | null): string =>
    searched.isInAll
      ? searchIn(board.swarm, view.words, swarm, item)
      : addressOf(swarm, { ...view, item });
  const back = $derived.by((): View | null => {
    if (view.source.type === 'author' && view.item !== null) return { ...view, item: null };
    return view.source.type === 'swarm' ? null : { source: FEED, words: '', item: own };
  });

  const newPost = $derived(
    isAmong
      ? newPostAmong(own === null ? null : { swarm: board.swarm, item: own })
      : newPostIn(board.swarm, own, topicIn(view)),
  );

  /** Also what the key `n` does. */
  function letIn(): void {
    const names = jump.list?.waiting.length ?? 0;
    const before = searched.list(view.words).rows ?? [];
    const count = choice.letIn(view, searched);
    jump.letIn();
    if (count === 0 && names === 0) return;
    listed?.toTop();
    if (count === 0) return;
    const [newest] = othersSince(before, searched.list(view.words).rows ?? []);
    // After too many the list only begins to load.
    if (newest && count !== 'many')
      columns?.showFresh(hrefOf(newest.board.swarm, newest.row.listed.item));
    if (!isFeed) return;
    void moving.again();
    if (count !== 'many' || width === 'phone') return;
    // The feed begins anew, and so does what is read beside it.
    choice.lastOpen = null;
    if (view.item !== null) go({ ...view, item: null }, 'replace');
  }
</script>

<Columns
  bind:this={columns}
  {room}
  name={nameIn(board.swarm, view, room.isSeveral)}
  open={open && { ...open, file }}
  lost={view.lost}
  {nobody}
  closed={hrefOf(board.swarm, null)}
  beside={hrefOf(open?.board.swarm ?? board.swarm, null)}
  back={back && addressOf(board.swarm, back)}
  isSearch={view.words !== ''}
  isUnasked={view.item === null}
  {isInbox}
  isSeveral={isAmong || (open !== null && open.board !== board)}
  {among}
  author={view.source.type === 'author' && !view.words ? view.source.name : null}
  {newPost}
  {letIn}
  kept={choice.kept}
>
  {#snippet list(isTouched)}
    <List
      bind:this={listed}
      {board}
      {boards}
      {among}
      {choice}
      {view}
      {open}
      {hits}
      {hrefOf}
      {isTouched}
      isPhone={width === 'phone'}
      isNarrow={width === 'narrow'}
      search={room.search}
      isSeveral={room.isSeveral}
      {letIn}
    />
  {/snippet}
</Columns>
