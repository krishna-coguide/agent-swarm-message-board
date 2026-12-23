<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { LiveTogether } from '../board/together.svelte';
  import type { Room } from '../frame/Frame.svelte';
  import { setCommon } from '../parts/common';
  import { addressOf, besideAll, inboxOf, newPostAmong, newPostIn } from '../router';
  import type { SigningOut } from '../signOut';
  import HerWords from '../unheard/HerWords.svelte';
  import { KeptWords } from '../unheard/kept.svelte';
  import type { Saving } from '../unheard/saving.svelte';
  import AllInbox from './AllInbox.svelte';
  import Columns from './Columns.svelte';
  import type { CommonInbox } from './common.svelte';
  import { isSame, type Placed } from './gathered.svelte';

  type Props = {
    together: LiveTogether;
    inbox: CommonInbox;
    /** The swarm she is in. Null while she looks at all of them together. */
    within: string | null;
    room: Room;
    /** What the address names. */
    open: { swarm: string; item: number } | null;
    /** Which file of it is read in its place, from 1. */
    file?: number;
    /** The swarm in which her own words are to be open. */
    kept: string | null;
    saving: Saving;
    signOutFrom: (swarm: string) => SigningOut;
  };
  let {
    together,
    inbox,
    within,
    room,
    open: asked,
    file,
    kept,
    saving,
    signOutFrom,
  }: Props = $props();
  // Also inside a swarm.
  setCommon();
  const { width } = $derived(room);
  let columns = $state<Columns>();
  let listed = $state<AllInbox>();
  let hers = $state<HerWords>();

  const keptWords = new KeptWords(
    untrack(() => together),
    () => kept,
  );
  const { closed } = $derived(keptWords);

  const boardOf = (swarm: string) => together.boards.find((board) => board.swarm === swarm);

  // Whoever presses it in the side from elsewhere comes for what is new, and has seen its number.
  untrack(() => inbox.isPressed && inbox.begin());

  const open = $derived.by((): Placed | null => {
    // Her next letters would vote on whatever stood there.
    if (kept) return null;
    if (asked) {
      const board = boardOf(asked.swarm);
      return board ? { board, item: asked.item } : null;
    }
    if (width === 'phone') return null;
    const { first } = inbox;
    return first && boardOf(first.board.swarm) === first.board ? first : null;
  });
  $effect(() => {
    if (open) inbox.opens(open);
  });

  const placeOf = (swarm: string, item: number) => inboxOf(within, swarm, item);
  const named = $derived(open && { swarm: open.board.swarm, item: open.item });
  /** In the swarm she is in. */
  const own = $derived(named?.swarm === within ? (named?.item ?? null) : null);
  const back = $derived(
    within === null
      ? besideAll('', named?.swarm, named?.item)
      : addressOf(within, { source: { type: 'swarm' }, words: '', item: own }),
  );
  const newPost = $derived(within === null ? newPostAmong(named) : newPostIn(within, own));

  function letIn(isFromSide: boolean): void {
    const come = inbox.letIn();
    if (!come) return;
    // What is not new comes in further down, and from the top nobody would see that anything has come.
    // By the side she comes for what is new.
    const first = isFromSide ? null : come.first;
    if (first) void listed?.toRow(placeOf(first.board.swarm, first.item));
    else listed?.toTop();
    // The open one, read by now, may stand below all that is new.
    const other = isFromSide ? inbox.news.find((one) => !isSame(one, open)) : null;
    const next = first ?? come.newest ?? other;
    if (next) columns?.showFresh(placeOf(next.board.swarm, next.item));
  }

  /** Also what the key `n` does. */
  const letInHere = () => letIn(false);

  // Below all that it uses: it runs at once.
  $effect.pre(() => {
    if (!inbox.isPressed) return;
    untrack(() => {
      inbox.forgetGone();
      letIn(true);
    });
    inbox.isPressed = false;
  });
</script>

<Columns
  bind:this={columns}
  {room}
  name="Inbox"
  open={open && { ...open, file }}
  instead={closed ? { view: herWords, turn: (pages) => hers?.turn(pages) } : null}
  closed={inboxOf(within)}
  beside={inboxOf(within, named?.swarm)}
  {back}
  isSearch={false}
  isUnasked={asked === null}
  isInbox
  isSeveral
  among={together.boards}
  author={null}
  {newPost}
  letIn={letInHere}
  kept={inbox.kept}
>
  {#snippet list(isTouched)}
    <AllInbox
      bind:this={listed}
      {together}
      {inbox}
      {open}
      {isTouched}
      hrefOf={placeOf}
      {newPost}
      isCommon={within === null}
      {kept}
      keptOf={(swarm) => inboxOf(within, swarm)}
      {signOutFrom}
      letIn={letInHere}
    />
  {/snippet}
</Columns>

{#snippet herWords()}
  {#if closed}
    <HerWords
      bind:this={hers}
      one={closed}
      all={together.wordsIn(closed.swarm)}
      signOut={signOutFrom(closed.swarm)}
      {saving}
      isCovering={width === 'phone'}
    />
  {/if}
{/snippet}
