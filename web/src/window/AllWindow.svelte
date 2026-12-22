<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board } from '../board/board';
  import type { LiveTogether } from '../board/together.svelte';
  import type { Room } from '../frame/Frame.svelte';
  import { besideAll, newPostAmong } from '../router';
  import AllList from './AllList.svelte';
  import Columns from './Columns.svelte';
  import type { Common } from './common.svelte';
  import type { Placed } from './gathered.svelte';

  type Props = {
    together: LiveTogether;
    common: Common;
    /** Of the swarm she was in last. */
    at: Board;
    room: Room;
    /** What the address names. */
    open: { swarm: string; item: number } | null;
    /** Which file of it is read in its place, from 1. */
    file?: number;
  };
  let { together, common, at, room, open: asked, file }: Props = $props();
  const { width, moving } = $derived(room);
  let columns = $state<Columns>();
  let listed = $state<AllList>();

  const feed = $derived(together.list({ type: 'swarm' }, ''));
  $effect(() => common.gathered.follow());

  // Whoever presses the feed in the side comes for what is new.
  $effect.pre(() => {
    if (!common.isPressed) return;
    untrack(letIn);
    common.isPressed = false;
  });

  const first = $derived.by((): Placed | null => {
    const { groups } = common.gathered;
    const row = groups && [...groups.calls, ...groups.each, ...groups.rest][0];
    return row ? { board: row.board, item: row.row.listed.item } : null;
  });
  const open = $derived.by((): Placed | null => {
    if (asked) {
      const board = together.boards.find(({ swarm }) => swarm === asked.swarm);
      return board ? { board, item: asked.item } : null;
    }
    const { last } = common;
    if (width === 'phone') return null;
    if (last) return together.boards.some((board) => board === last.board) ? last : null;
    return first;
  });
  $effect(() => {
    if (open) common.last = open;
  });
  // What is open stands above it, and she may answer that.
  const newPost = $derived(newPostAmong(open && { swarm: open.board.swarm, item: open.item }));

  /** Also what the key `n` does. */
  function letIn(): void {
    const count = common.letIn();
    if (count === 0) return;
    listed?.toTop();
    const newest = feed.rows?.find(({ board, row }) => row.listed.author !== board.me);
    // After too many the list only begins to load.
    if (newest && count !== 'many')
      columns?.showFresh(besideAll(newest.board.swarm, newest.row.listed.item));
    void moving.again();
  }
</script>

<Columns
  bind:this={columns}
  {room}
  name="Feed"
  open={open && { ...open, file }}
  closed={besideAll(null)}
  beside={besideAll(open?.board.swarm ?? at.swarm)}
  back={null}
  isSearch={false}
  isUnasked={asked === null}
  isInbox={false}
  isSeveral
  author={null}
  {newPost}
  {letIn}
  kept={common.kept}
>
  {#snippet list(isTouched)}
    <AllList bind:this={listed} {together} {common} {open} {newPost} {isTouched} {letIn} />
  {/snippet}
</Columns>
