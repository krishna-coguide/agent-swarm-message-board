<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board } from '../board/board';
  import type { Room } from '../frame/Frame.svelte';
  import { getAddressOf, isCommon } from '../parts/common';
  import { type Go, newPostAmong, newPostIn, topicIn, type View } from '../router';
  import { type Choice, keyOf, rowsOf } from './choice.svelte';
  import Columns from './Columns.svelte';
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
  };
  let { board, boards, among, choice, view, go, room, file, nobody }: Props = $props();
  const { width, moving } = $derived(room);
  /** Somebody's sentences, read from among several swarms. */
  const isAmong = isCommon();
  const addressOf = getAddressOf();
  let columns = $state<Columns>();
  let listed = $state<List>();

  const FEED = { type: 'swarm' } as const;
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
    const [shown, inFeed] = [list, firstInFeed];
    // Neither does a list that comes while she answers: her next letters would vote on another post.
    if (choice.lastOpen !== null && document.activeElement?.closest('.post form'))
      return choice.lastOpen;
    // What is open stays until it is known. Beside the Inbox it would count as read.
    if (!isListed) return isInbox ? null : choice.lastOpen;
    return untrack(() => {
      const rows = rowsOf(shown);
      const numbers = rows.map(({ listed }) => listed.item);
      const { lastOpen } = choice;
      // Beside a search stays what was being read, or what was opened in it as long as it is found.
      if (view.words && lastOpen !== null)
        return numbers.includes(lastOpen) ? lastOpen : (choice.beforeSearch ?? lastOpen);
      const call = isInbox && rows.find((row) => shown.isNew(row));
      if (call) return call.listed.item;
      const isEmpty = !isFeed && !rows.length;
      if (lastOpen !== null && (isEmpty || numbers.includes(lastOpen))) return lastOpen;
      return isFeed || isEmpty ? inFeed : (numbers[0] ?? null);
    });
  });
  // Beside an address that leads nowhere she would take it for what was meant.
  const isNowhere = $derived(Boolean(view.lost || nobody));
  const open = $derived(view.item ?? (width === 'phone' || isNowhere ? null : first));
  $effect(() => {
    if (open !== null) choice.lastOpen = open;
  });

  const closed = $derived(addressOf(board.swarm, { ...view, item: null }));
  const back = $derived.by((): View | null => {
    if (view.source.type === 'author' && view.item !== null) return { ...view, item: null };
    return view.source.type === 'swarm' ? null : { source: FEED, words: '', item: open };
  });

  const newPost = $derived(
    isAmong
      ? newPostAmong(open === null ? null : { swarm: board.swarm, item: open })
      : newPostIn(board.swarm, open, topicIn(view)),
  );

  /** Also what the key `n` does. */
  function letIn(): void {
    const count = choice.letIn(view);
    if (count === 0) return;
    listed?.toTop();
    const newest = rowsOf(list).find(({ listed }) => listed.author !== board.me);
    // After too many the list only begins to load.
    if (newest && count !== 'many')
      columns?.showFresh(addressOf(board.swarm, { ...view, item: newest.listed.item }));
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
  open={open === null ? null : { board, item: open, file }}
  lost={view.lost}
  {nobody}
  {closed}
  beside={closed}
  back={back && addressOf(board.swarm, back)}
  isSearch={view.words !== ''}
  isUnasked={view.item === null}
  {isInbox}
  isSeveral={isAmong}
  {among}
  author={view.source.type === 'author' && !view.words ? view.source.name : null}
  enter={() => listed?.enter()}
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
      {isTouched}
      isPhone={width === 'phone'}
      isNarrow={width === 'narrow'}
      search={room.search}
      isSeveral={room.isSeveral}
      {letIn}
    />
  {/snippet}
</Columns>
