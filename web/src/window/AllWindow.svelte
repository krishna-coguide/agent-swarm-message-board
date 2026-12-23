<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board } from '../board/board';
  import type { LiveTogether } from '../board/together.svelte';
  import type { Room } from '../frame/Frame.svelte';
  import { besideAll, newPostAmong } from '../router';
  import type { SigningOut } from '../signOut';
  import HerWords from '../unheard/HerWords.svelte';
  import { KeptWords } from '../unheard/kept.svelte';
  import type { Saving } from '../unheard/saving.svelte';
  import AllList from './AllList.svelte';
  import { rowsOf } from './choice.svelte';
  import Columns from './Columns.svelte';
  import { type Common, othersSince } from './common.svelte';
  import type { Placed } from './gathered.svelte';

  type Props = {
    together: LiveTogether;
    common: Common;
    room: Room;
    /** Empty if nothing is searched. */
    words: string;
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
    common,
    room,
    words,
    open: asked,
    file,
    kept,
    saving,
    signOutFrom,
  }: Props = $props();
  const { width, moving } = $derived(room);
  let columns = $state<Columns>();
  let listed = $state<AllList>();
  let hers = $state<HerWords>();

  const FEED = { type: 'swarm' } as const;
  $effect.pre(() => common.search(words !== ''));
  $effect(() => common.gathered.follow());

  // Whoever presses the feed in the side comes for what is new.
  $effect.pre(() => {
    if (!common.isPressed) return;
    untrack(() => {
      common.forgetGone();
      letIn('');
    });
    common.isPressed = false;
  });

  const first = $derived.by((): Placed | null => {
    if (common.last === null) return null;
    const { groups } = common.gathered;
    const row = groups && [...groups.calls, ...groups.each, ...groups.rest][0];
    return row ? { board: row.board, item: row.row.listed.item } : null;
  });
  const isHere = (one: Placed) => together.boards.some((board) => board === one.board);
  /** Whether a search has found something, and what is open is or is not among it. */
  const isKnown = $derived.by(() => {
    const { rows } = together.list(FEED, words);
    const { last } = common;
    const hasAnswered = (board: Board) => board.list(FEED, words).rows !== null;
    if (last) return rows !== null && isHere(last) && hasAnswered(last.board);
    const isOwed = (board: Board) => board.offlineSince === null && !hasAnswered(board);
    return Boolean(rows?.length) || !together.boards.some(isOwed);
  });
  // As beside the search of one swarm: what was being read stays, or what was opened in it as long as it
  // is found. If nothing was, its first one opens, or that of the feed beside an empty list.
  const besideSearch = $derived.by((): Placed | null => {
    const { last } = common;
    const inFeed = first;
    // What is open stays until it is known, and also while she answers: her next letters would vote on
    // another post.
    if (!isKnown || (last && document.activeElement?.closest('.post form'))) return last ?? null;
    return untrack(() => {
      if (last) {
        const rows = rowsOf(last.board.list(FEED, words));
        const isFound = rows.some(({ listed }) => listed.item === last.item);
        return isFound ? last : (common.beforeSearch ?? last);
      }
      const [found] = together.list(FEED, words).rows ?? [];
      return found ? { board: found.board, item: found.row.listed.item } : inFeed;
    });
  });
  const keptWords = new KeptWords(
    untrack(() => together),
    () => kept,
  );
  const { closed } = $derived(keptWords);

  const open = $derived.by((): Placed | null => {
    // Her next letters would vote on whatever stood there.
    if (kept) return null;
    if (asked) {
      const board = together.boards.find(({ swarm }) => swarm === asked.swarm);
      return board ? { board, item: asked.item } : null;
    }
    if (width === 'phone') return null;
    const left = words ? besideSearch : (common.last ?? first);
    return left && isHere(left) ? left : null;
  });
  $effect(() => {
    if (open) common.last = open;
  });
  // What is open stands above it, and she may answer that.
  const newPost = $derived(newPostAmong(open && { swarm: open.board.swarm, item: open.item }));

  /** Also what the key `n` does. */
  function letIn(words: string): void {
    const before = together.list(FEED, words).rows ?? [];
    const count = common.letIn(words);
    if (count === 0) return;
    listed?.toTop();
    const [newest] = othersSince(before, together.list(FEED, words).rows ?? []);
    // After too many the list only begins to load.
    if (newest && count !== 'many')
      columns?.showFresh(besideAll(words, newest.board.swarm, newest.row.listed.item));
    if (!words) void moving.again();
  }
</script>

<Columns
  bind:this={columns}
  {room}
  name={words ? 'Results' : 'Feed'}
  open={open && { ...open, file }}
  instead={closed ? { view: herWords, turn: (pages) => hers?.turn(pages) } : null}
  closed={besideAll(words)}
  beside={besideAll(words, open?.board.swarm)}
  back={null}
  isSearch={words !== ''}
  isUnasked={asked === null}
  isInbox={false}
  isSeveral
  among={together.boards}
  author={null}
  {newPost}
  letIn={() => letIn(words)}
  enter={() => listed?.enter()}
  kept={common.kept}
>
  {#snippet list(isTouched)}
    <AllList
      bind:this={listed}
      {together}
      {common}
      {words}
      {open}
      {kept}
      {isTouched}
      {newPost}
      search={room.search}
      letIn={() => letIn(words)}
      {signOutFrom}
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
