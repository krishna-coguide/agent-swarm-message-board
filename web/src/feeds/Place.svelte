<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte';
  import type { Board } from '../board/board';
  import { once } from '../board/once.svelte';
  import type { Room } from '../frame/Frame.svelte';
  import { getNow } from '../parts/clock.svelte';
  import { addressOf, goTo, newPostIn, type View } from '../router';
  import { bestKeyOf, type Choice, keyOf } from '../window/choice.svelte';
  import Columns from '../window/Columns.svelte';
  import { nameOf } from '../window/List.svelte';
  import PlaceList from './PlaceList.svelte';
  import { isNothing, isSame, NOTHING } from './parts';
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
  const FOLLOWING = 'following';
  const toFollowing: View = {
    source: { type: 'subscription', name: FOLLOWING },
    words: '',
    item: null,
  };
  const isPhone = $derived(room.width === 'phone');
  let columns = $state<Columns>();
  let listed = $state<PlaceList>();

  const reading = untrack(() => new Reading(board, feed));
  onDestroy(() => reading.leave());
  // What stood there the last time is another list by now.
  const fromTheTop = () => {
    for (const key of [keyOf(view), bestKeyOf(view)]) choice.places[key] = 0;
  };
  untrack(fromTheTop);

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

  /** Its sentence stands open in the place of the list. */
  let isOpened = $state.raw(false);
  // Out of her sight it may become what the feed is by now.
  const isCovered = $derived(isOpened || (isPhone && view.item !== null));
  // What she sees counts as looked at: not behind a post or below an open sentence, and anew when
  // another list has come there.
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

  /** The one that is open, or that brings back a feed that has ended elsewhere. */
  let sentence = $state.raw<OpenSentence | null>(null);
  let leaveSentence = () => {};
  onDestroy(() => leaveSentence());
  /** Always from the start: what it holds may be older than the feed. Only one with a press on its way
   * is the same again. */
  function attend(): OpenSentence | null {
    leaveSentence();
    const going = new AbortController();
    const opened = board.presses.of(feed);
    const stop = opened?.attend(() => void closeKept(opened, going.signal));
    sentence = opened;
    leaveSentence = () => {
      going.abort();
      stop?.();
    };
    return sentence;
  }
  function letGo(): void {
    leaveSentence();
    leaveSentence = () => {};
    sentence = null;
    isOpened = false;
  }

  async function openSentence(at: 'sentence' | 'plus' | 'more'): Promise<void> {
    if (feed === FOLLOWING || !attend()) return;
    if (at === 'plus') sentence?.shaping.choose();
    isOpened = true;
    await tick();
    // A finger would get a keyboard.
    if (!isTouched) listed?.toSentence();
  }
  let isTouched = false;

  /** The place comes back with the new words and their rows, and not first with the old ones. That can
   * take a while, and if she has gone on with the sentence by then, she is not led away from it. */
  async function closeKept({ shaping }: OpenSentence, signal: AbortSignal): Promise<void> {
    const holds = await once(() => {
      const holds = board.feeds?.get(feed) ?? NOTHING;
      return isNothing(holds) || isSame(holds, reading.follows) ? holds : null;
    }, signal);
    fromTheTop();
    choice.round += 1;
    if (!shaping.choosing && !shaping.running && isSame(shaping.wants, holds)) letGo();
  }
  const isEnded = $derived(sentence?.shaping.isEnded ?? false);
  const out = $derived(
    isEnded
      ? { label: nameOf(toFollowing), go: () => goTo(addressOf(board.swarm, toFollowing), 'push') }
      : { label: nameOf(view), go: letGo },
  );

  /** Where she was when it came back. The line says so until she goes on. */
  let backAt = $state.raw<View | null>(null);
  async function bringBack(): Promise<void> {
    await attend()?.shaping.bringBack(feed);
    if (reading.isEnded || isOpened) return;
    backAt = view;
    // If it ends once more, it has other last words by then.
    letGo();
  }
  const now = getNow();
  const stands = $derived.by((): Stands => {
    if (!reading.isEnded) return { type: backAt === view ? 'back' : 'sentence' };
    const isOffline = board.offlineSince !== null;
    const moment = sentence?.shaping.momentAt(now());
    if (!moment) return { type: 'ended', isResting: isOffline, said: null };
    const { running, last } = moment;
    const hasNews = running ? isOffline : last?.outcome.type !== 'ended';
    const said = hasNews ? spokenLine(smallLineOf(moment, now())) : null;
    return { type: 'ended', isResting: isOffline || running !== null, said };
  });

  /** Also what the key `n` does. */
  async function letIn(): Promise<void> {
    if (isOpened || reading.waiting === 0) return;
    await reading.renew();
    choice.round += 1;
    listed?.toTop();
    const newest = reading.fresh?.find(({ listed }) => listed.author !== board.me);
    if (newest) columns?.showFresh(addressOf(board.swarm, { ...view, item: newest.listed.item }));
  }

  // Whoever presses its row in the side has seen the number, and comes for what is new. It runs at once
  // when the page is made by that press, so it stands below all that it needs.
  $effect.pre(() => {
    if (choice.pressed !== keyOf(view)) return;
    choice.pressed = null;
    untrack(() => {
      letGo();
      void letIn();
    });
  });

  const closed = $derived(addressOf(board.swarm, { ...view, item: null }));
  const newPost = $derived(newPostIn(board.swarm, open));
</script>

<svelte:document onvisibilitychange={() => void comeBack()} />
<svelte:window onpointerdown={({ pointerType }) => (isTouched = pointerType === 'touch')} />

<Columns
  bind:this={columns}
  {room}
  name={nameOf(view)}
  open={open === null ? null : { board, item: open, file }}
  {closed}
  beside={closed}
  back={isOpened
    ? out.go
    : addressOf(board.swarm, { source: { type: 'swarm' }, words: '', item: open })}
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
      sentence={isOpened ? sentence : null}
      {out}
      onopen={(at) => void openSentence(at)}
      onbringback={() => void bringBack()}
      letIn={() => void letIn()}
    />
  {/snippet}
</Columns>
