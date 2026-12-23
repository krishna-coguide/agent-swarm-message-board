<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import type { Board } from '../board/board';
  import { once } from '../board/once.svelte';
  import type { Room } from '../frame/Frame.svelte';
  import { getNow } from '../parts/clock.svelte';
  import { addressOf, newPostIn, type View } from '../router';
  import { bestKeyOf, type Choice, keyOf } from '../window/choice.svelte';
  import Columns from '../window/Columns.svelte';
  import { nameOf } from '../window/List.svelte';
  import PlaceList from './PlaceList.svelte';
  import type { Stands } from './PlaceHead.svelte';
  import type { OpenSentence } from './presses.svelte';
  import { Reading } from './reading.svelte';
  import { smallLineOf, spokenLine } from './smallLine';

  /** One of her feeds, with what is open beside it. Another feed makes another one. */
  type Props = {
    board: Board;
    /** Of all her swarms. */
    boards: readonly Board[];
    choice: Choice;
    /** Its name. `following` is one of them. */
    feed: string;
    view: View;
    room: Room;
    /** Which file of the open item is read in its place, from 1. */
    file?: number;
  };
  let { board, boards, choice, feed, view, room, file }: Props = $props();
  const isPhone = $derived(room.width === 'phone');
  let columns = $state<Columns>();
  let listed = $state<PlaceList>();

  const reading = untrack(() => new Reading(board, feed));
  onDestroy(() => reading.leave());
  // What stood there the last time is another list by now.
  untrack(() => {
    for (const key of [keyOf(view), bestKeyOf(view)]) choice.places[key] = 0;
  });

  const rows = $derived([...(reading.fresh ?? []), ...reading.earlier]);
  // Nothing new: the earlier ones stand there at once, or nothing would.
  let isBegun = false;
  $effect(() => {
    if (isBegun || !reading.fresh || !reading.isWhole) return;
    isBegun = true;
    if (reading.fresh.length === 0 && reading.hasEarlier) untrack(() => reading.showEarlier());
  });
  const isThere = $derived(reading.fresh !== null);
  const isEmpty = $derived(rows.length === 0);
  // What is open stays if it is among the rows, or else the first one opens: never one from elsewhere.
  // Decided once: neither new rows nor another list change what is being read.
  let isDecided = false;
  const first = $derived.by(() => {
    if (!isThere || isDecided) return choice.lastOpen;
    if (isEmpty) return null;
    isDecided = true;
    return untrack(() => {
      const { lastOpen } = choice;
      const numbers = rows.map(({ listed }) => listed.item);
      const isWriting = document.activeElement?.closest('.post form');
      if (lastOpen !== null && (isWriting || numbers.includes(lastOpen))) return lastOpen;
      return numbers[0] ?? null;
    });
  });
  const open = $derived(view.item ?? (isPhone ? null : first));
  $effect(() => {
    if (open !== null) choice.lastOpen = open;
  });

  // Whoever presses its row in the side has seen the number, and comes for what is new.
  $effect.pre(() => {
    if (choice.pressed !== keyOf(view)) return;
    choice.pressed = null;
    untrack(() => void letIn());
  });

  // Out of her sight it may become what the feed is by now.
  const isCovered = $derived(isPhone && view.item !== null);
  // What she sees counts as looked at: not behind a post, and anew when another list has come there.
  $effect(() => {
    void reading.best;
    if (isThere && !isCovered) untrack(() => reading.opened());
  });
  $effect(() => {
    if (isCovered) reading.catchUp();
  });
  let returning = new AbortController();
  onDestroy(() => returning.abort());
  /** What has become of her feeds while she was in another tab is heard only a moment after she is back.
   * Without a line that can take hours, and by then she reads. */
  async function comeBack(): Promise<void> {
    returning.abort();
    if (document.visibilityState !== 'visible') return;
    const { feeds } = board;
    returning = new AbortController();
    const heard = await once(() => {
      if (board.offlineSince !== null) return 'nothing';
      return board.feeds === feeds ? null : 'feeds';
    }, returning.signal);
    if (heard === 'feeds') reading.catchUp();
  }

  /** Of the feed that has ended elsewhere, from her press until it is back. */
  let sentence = $state.raw<OpenSentence | null>(null);
  let leaveSentence = () => {};
  onDestroy(() => leaveSentence());
  /** Where she was when it came back. The line says so until she goes on. */
  let backAt = $state.raw<View | null>(null);
  async function bringBack(): Promise<void> {
    if (!sentence) {
      sentence = board.presses.of(feed);
      leaveSentence = sentence?.attend(() => {}) ?? leaveSentence;
    }
    await sentence?.shaping.bringBack(feed);
    if (reading.isEnded) return;
    backAt = view;
    // If it ends once more, it has other last words by then.
    leaveSentence();
    leaveSentence = () => {};
    sentence = null;
  }
  const now = getNow();
  const stands = $derived.by((): Stands => {
    if (!reading.isEnded) return { type: backAt === view ? 'back' : 'sentence' };
    const moment = sentence?.shaping.momentAt(now());
    if (!moment) return { type: 'ended', isResting: false, said: null };
    const { running, isOffline, last } = moment;
    const hasNews = running ? isOffline : last?.outcome.type !== 'ended';
    const said = hasNews ? spokenLine(smallLineOf(moment, now())) : null;
    return { type: 'ended', isResting: running !== null, said };
  });

  /** Also what the key `n` does. */
  async function letIn(): Promise<void> {
    if (reading.waiting === 0) return;
    await reading.renew();
    choice.round += 1;
    listed?.toTop();
    const newest = reading.fresh?.find(({ listed }) => listed.author !== board.me);
    if (newest) columns?.showFresh(addressOf(board.swarm, { ...view, item: newest.listed.item }));
  }

  const closed = $derived(addressOf(board.swarm, { ...view, item: null }));
  const newPost = $derived(newPostIn(board.swarm, open));
</script>

<svelte:document onvisibilitychange={() => void comeBack()} />

<Columns
  bind:this={columns}
  {room}
  name={nameOf(view)}
  open={open === null ? null : { board, item: open, file }}
  {closed}
  beside={closed}
  back={addressOf(board.swarm, { source: { type: 'swarm' }, words: '', item: open })}
  isSearch={false}
  isUnasked={view.item === null}
  isInbox={false}
  author={null}
  {newPost}
  letIn={() => void letIn()}
  kept={choice.kept}
>
  {#snippet list(isTouched)}
    <PlaceList
      bind:this={listed}
      {board}
      {boards}
      {isPhone}
      {choice}
      {reading}
      {view}
      {open}
      {isTouched}
      {newPost}
      {stands}
      onbringback={() => void bringBack()}
      letIn={() => void letIn()}
    />
  {/snippet}
</Columns>
