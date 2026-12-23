<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte';
  import type { Board } from '../board/board';
  import { LIMITS } from '../board/contract';
  import { once } from '../board/once.svelte';
  import type { Room } from '../frame/Frame.svelte';
  import { FOLLOWING } from '../frame/leads';
  import type { Swarm } from '../frame/swarm';
  import { getNow } from '../parts/clock.svelte';
  import { sleeps } from '../parts/sleeps';
  import { addressOf, goTo, newPostIn, type View } from '../router';
  import { wayToHers } from '../somebody/wayToHers';
  import { wayBack } from '../somebody/way';
  import type { Follows } from '../wire';
  import { bestKeyOf, type Choice, keyOf } from '../window/choice.svelte';
  import Columns from '../window/Columns.svelte';
  import { nameOf } from '../window/List.svelte';
  import PlaceList from './PlaceList.svelte';
  import { inOrderOf, isNothing, isSame, NOTHING } from './parts';
  import type { Stands } from './PlaceHead.svelte';
  import type { OpenSentence } from './presses.svelte';
  import { Reading } from './reading.svelte';
  import { smallLineOf, spokenLine } from './smallLine';

  /** One of her feeds, with what is open beside it. Another feed makes another one. */
  type Props = {
    board: Board;
    /** Of all her swarms, while the page is not still: then only this one. */
    boards: readonly Board[];
    /** Of all her swarms. */
    among: readonly Board[];
    /** Those that nobody hears too. */
    swarms: readonly Swarm[];
    choice: Choice;
    /** Its name. `following` is one of them. */
    feed: string;
    view: View;
    room: Room;
    /** Which file of the open item is read in its place, from 1. */
    file?: number;
  };
  let { board, boards, among, swarms, choice, feed, view, room, file }: Props = $props();
  const placeOf = (name: string): View => ({
    source: { type: 'subscription', name },
    words: '',
    item: null,
  });
  const isFollowing = $derived(feed === FOLLOWING.name);
  /** Where she came from. It stays while a post covers the list. */
  const way = untrack(() => wayToHers(board.me) ?? wayBack(board.swarm));
  const isPhone = $derived(room.width === 'phone');
  let columns = $state<Columns>();
  let listed = $state<PlaceList>();

  const reading = untrack(() => new Reading(board, feed, askAnew));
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
  let sentence = $state.raw<OpenSentence | null>(null);
  /** She follows nothing, has begun nothing and has no room to: then her feeds stand there, until she
   * leaves. */
  let isCrowded = $state(false);
  /** She followed nothing when it opened, so no list lies behind it. Until she leaves. */
  let isAlone = $state(false);
  /** The open sentence says what the list of all she follows is made of, so that stays below it, whole. */
  const isLiving = $derived(
    isFollowing &&
      isOpened &&
      sentence !== null &&
      !sentence.shaping.choosing &&
      !sentence.shaping.needsRoom &&
      isSame(sentence.wants, reading.follows),
  );
  /** What the untouched sentence was answered before has not got what has just come in. Below one that she has
   * changed, and beside the names, nothing moves without her. */
  function askAnew(): void {
    if (isLiving) sentence?.shaping.askAnew();
  }
  // Out of her sight it may become what the feed is by now.
  const isCovered = $derived((isOpened && !isLiving) || (isPhone && view.item !== null));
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

  let leaveSentence = () => {};
  onDestroy(() => leaveSentence());
  /** The one that opens, or that brings back a feed that has ended elsewhere. In Following it is that of a
   * new one. Otherwise it begins from the start, for what it holds may be older than the feed: only one with
   * a press on its way is the same again. */
  function attend(): OpenSentence | null {
    leaveSentence();
    const going = new AbortController();
    const opened = board.presses.of(isFollowing ? null : feed);
    const stop = opened?.attend(
      (name, hasMoved) => {
        if (!isFollowing) void closeKept(opened, going.signal);
        // She reads or writes there by now, and finds it in the side.
        else if (hasMoved) letGo();
        else goTo(addressOf(board.swarm, placeOf(name)), 'push');
      },
      () => view,
    );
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

  /** What she follows now, in the order in which she has just seen it. It is asked each time, and the same
   * again as long as nothing has changed. */
  function seenAs(shown: Follows): () => Follows {
    let [now, words] = [NOTHING, NOTHING];
    return () => {
      if (now !== reading.follows) {
        now = reading.follows;
        words = inOrderOf(shown, now);
      }
      return words;
    };
  }

  /** `shown`: her words as they stood there. */
  async function openSentence(
    at: 'sentence' | 'plus' | 'more',
    shown = NOTHING,
    takesKeys = true,
  ): Promise<void> {
    if (isFollowing) {
      // It begins with what she follows now, and so does the list.
      reading.catchUp();
      board.presses.startFrom(at === 'more' ? () => NOTHING : seenAs(shown));
    }
    if (!attend()) return;
    isAlone = followsNothing;
    isCrowded =
      followsNothing &&
      sentence !== null &&
      isNothing(sentence.wants) &&
      sentence.shaping.noRoom === LIMITS.agent_max_subscriptions;
    if (at === 'plus') sentence?.shaping.choose();
    isOpened = true;
    await tick();
    // A finger would get a keyboard.
    if (takesKeys && !isTouched && !isCrowded) listed?.toSentence();
  }
  let isTouched = false;

  /** The place comes back with the new words and their rows, and not first with the old ones. That can
   * take a while, and if she has gone on with the sentence by then, she is not led away from it. */
  async function closeKept({ shaping }: OpenSentence, signal: AbortSignal): Promise<void> {
    shaping.isClosing = true;
    const holds = await once(() => {
      const holds = board.feeds?.get(feed) ?? NOTHING;
      return isNothing(holds) || isSame(holds, reading.follows) ? holds : null;
    }, signal);
    shaping.isClosing = false;
    fromTheTop();
    choice.round += 1;
    // Somebody can have changed the feed since. Only what she has done to the sentence keeps it open.
    const isHers = shaping.isChanged && !isSame(shaping.wants, holds);
    if (!isNothing(holds) && !shaping.choosing && !shaping.running && !isHers) letGo();
  }
  const out = $derived.by(() => {
    if (followsNothing) return way;
    if (!sentence?.shaping.isEnded) return { label: nameOf(view), go: letGo };
    const following = placeOf(FOLLOWING.name);
    return {
      label: nameOf(following),
      go: () => goTo(addressOf(board.swarm, following), 'push'),
    };
  });

  /** When she came. Whoever takes back the last thing here keeps the list until she goes. */
  const followsNothing = $derived(
    isFollowing &&
      board.feeds !== null &&
      !board.feeds.has(FOLLOWING.name) &&
      isNothing(reading.follows),
  );
  const coming = new AbortController();
  onDestroy(() => coming.abort());
  // There is no list to read then: the sentence stands open with the names to choose from. Where no keyboard
  // comes over them she can type at once, unless she does so elsewhere by now.
  void once(() => followsNothing || null, coming.signal).then(() =>
    openSentence(
      'more',
      NOTHING,
      !sleeps.current && !document.activeElement?.matches('input, textarea'),
    ),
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
    // Who follows nothing any more has ended nothing.
    if (!reading.isEnded || isFollowing) return { type: backAt === view ? 'back' : 'sentence' };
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
    if ((isOpened && !isLiving) || reading.waiting === 0) return;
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
      if (!followsNothing) letGo();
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
  {among}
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
      {among}
      {swarms}
      width={room.width}
      {choice}
      {reading}
      {view}
      {open}
      {isTouched}
      {newPost}
      {stands}
      sentence={isOpened ? sentence : null}
      {isFollowing}
      {isCrowded}
      {isAlone}
      {isLiving}
      {way}
      {out}
      onopen={(at, shown) => void openSentence(at, shown)}
      onbringback={() => void bringBack()}
      letIn={() => void letIn()}
    />
  {/snippet}
</Columns>
