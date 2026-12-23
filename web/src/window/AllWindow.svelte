<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { LiveTogether } from '../board/together.svelte';
  import type { Room } from '../frame/Frame.svelte';
  import { besideAll, newPostAmong } from '../router';
  import type { SigningOut } from '../signOut';
  import HerWords from '../unheard/HerWords.svelte';
  import { KeptWords } from '../unheard/kept.svelte';
  import type { Saving } from '../unheard/saving.svelte';
  import AllList from './AllList.svelte';
  import { besideSearch } from './besideSearch';
  import Columns from './Columns.svelte';
  import { type Common, othersSince } from './common.svelte';
  import type { Placed } from './gathered.svelte';
  import type { Hits } from './hits.svelte';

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
    firstFeedIn: string | null;
    hits: Hits;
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
    firstFeedIn,
    hits,
  }: Props = $props();
  const { width, moving } = $derived(room);
  let columns = $state<Columns>();
  let listed = $state<AllList>();
  let hers = $state<HerWords>();

  // Above what uses it: some of that runs at once.
  const { jump, searched } = $derived(hits);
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
    const { last, beforeSearch: before } = common;
    // Looked at with any letters, or it would be let go for a moment and asked for again before the posts.
    const inFeed = first;
    // As long as no posts are asked for, nothing opens beside the letters.
    const inSearch = () =>
      jump.asksPosts ? besideSearch(searched, words, { last: last ?? null, before, inFeed }) : last;
    const left = words ? inSearch() : (last ?? inFeed);
    return left && isHere(left) ? left : null;
  });
  $effect(() => {
    if (open) common.last = open;
  });
  // What is open stands above it, and she may answer that.
  const newPost = $derived(newPostAmong(open && { swarm: open.board.swarm, item: open.item }));

  /** Also what the key `n` does. */
  function letIn(words: string): void {
    const names = jump.list?.waiting.length ?? 0;
    const before = together.list(FEED, words).rows ?? [];
    const count = common.letIn(words);
    jump.letIn();
    if (count === 0 && names === 0) return;
    listed?.toTop();
    if (count === 0) return;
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
      isPhone={width === 'phone'}
      {newPost}
      {firstFeedIn}
      {hits}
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
