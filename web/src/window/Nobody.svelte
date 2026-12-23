<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board } from '../board/board';
  import type { Room } from '../frame/Frame.svelte';
  import NewPostLink from '../parts/NewPostLink.svelte';
  import { addressOf, type Go, newPostIn, type View } from '../router';
  import { Names } from '../writing/told.svelte';
  import { type Alike, alikeTo } from './alike';
  import type { Choice } from './choice.svelte';
  import Columns from './Columns.svelte';
  import type { Hits } from './hits.svelte';
  import Near from './Near.svelte';
  import Shelf from './Shelf.svelte';
  import Window from './Window.svelte';

  type Props = {
    board: Board;
    /** As in Window. */
    boards: readonly Board[];
    among: readonly Board[];
    choice: Choice;
    /** Nobody has it. */
    name: string;
    go: Go;
    room: Room;
    hits: Hits;
  };
  let { board, boards, among, choice, name, go, room, hits }: Props = $props();

  const FEED: View = { source: { type: 'swarm' }, words: '', item: null };
  const names = $derived(new Names((call, signal) => board.ask(call, signal)));
  const asked = $derived(alikeTo(name, names.find).catch(() => null));
  const here = $derived(addressOf(board.swarm, { ...FEED, source: { type: 'author', name } }));
</script>

{#snippet beside()}<NewPostLink href={newPostIn(board.swarm, null)} />{/snippet}

{#snippet page(alike: Alike | null, isKnown: boolean)}
  <Columns
    {room}
    kept={choice.kept}
    {name}
    open={null}
    nobody={name}
    closed={here}
    beside={here}
    back={addressOf(board.swarm, FEED)}
    isSearch={false}
    isUnasked={false}
    isInbox={false}
    {among}
    author={null}
    newPost={newPostIn(board.swarm, null)}
    letIn={() => {}}
  >
    {#snippet list()}
      <Shelf
        {name}
        {beside}
        isSearch={false}
        places={choice.places}
        place={here}
        children={isKnown ? rows : null}
      />
      {#snippet rows()}
        {#if room.width === 'phone'}<p>Nobody has this name</p>{/if}
        {#if alike}
          <h2>Names that begin with {alike.start}</h2>
          {#each alike.names as name (name)}
            <Near swarm={board.swarm} source={{ type: 'author', name }} isAmongNames />
          {/each}
        {/if}
      {/snippet}
    {/snippet}
  </Columns>
{/snippet}

{#await asked}
  {@render page(null, false)}
{:then alike}
  {#if alike || room.width === 'phone'}
    {@render page(alike, true)}
  {:else}
    <Window {board} {boards} {among} {choice} view={FEED} {go} {room} {hits} nobody={name} />
  {/if}
{/await}
