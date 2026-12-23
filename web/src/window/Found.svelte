<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { PlacedRow } from '../board/board';
  import type { Place } from '../jump/places';
  import Places from '../jump/Places.svelte';
  import type { Hits } from './hits.svelte';
  import { ratingOf } from './members';
  import Near from './Near.svelte';
  import SearchLine from './SearchLine.svelte';

  type Props = {
    hits: Hits;
    /** The open swarm. Null where all of hers are. */
    swarm: string | null;
    /** No head above the rows says her word, or the one that is nowhere. */
    isHeadless: boolean;
    /** `isOld`: for the letters before, and the field does not lead there. */
    rows: Snippet<[some: readonly PlacedRow[], searched: string, isOld: boolean]>;
  };
  let { hits, swarm, isHeadless, rows }: Props = $props();

  const { stands, words, jump, about, searched } = $derived(hits);
  const list = $derived(jump.list);
  const apart = $derived(stands?.isSaid ? stands.apart : null);
  const places = $derived(list?.places ?? []);
  const members = $derived(stands?.members ?? []);
  /** While the posts of the same letter come nothing is old. */
  const typedBefore = $derived(stands?.isOld && stands.typed !== words ? stands.typed : null);
  const hasRows = $derived(places.length + members.length > 0);
  /** With several swarms one of them can always be late. Inside one it is said beside the way out of that
   * search (`OneOrAll`). */
  const hasLine = $derived(swarm === null && searched.names.length > 1 && hits.keepsLine);
  const near = $derived([
    ...(apart ? (stands?.others ?? []) : []),
    ...(apart ? (stands?.near ?? []) : []).map(({ board, topic }) => ({
      kind: 'topic' as const,
      name: topic.name,
      swarm: board.swarm,
    })),
  ]);
  /** In the order in which they came, for so the arrows go through them. */
  const runsOf = (late: readonly Place[]) =>
    late.reduce<Place[][]>((runs, place) => {
      const last = runs.at(-1);
      const isNext = last && (last[0]?.kind === 'member') === (place.kind === 'member');
      return isNext ? [...runs.slice(0, -1), [...last, place]] : [...runs, [place]];
    }, []);
  const above = $derived(list?.above ?? 0);
  const runsAbove = $derived(runsOf((list?.late ?? []).slice(0, above)));
  const runsBelow = $derived(runsOf((list?.late ?? []).slice(above)));
  /** Below the last of those who stand above it. */
  const showPosts = $derived(
    list?.below === 'unasked' && list.above !== null ? () => jump.showPosts() : undefined,
  );
  const boardOf = (swarm: string) => searched.boards.find((board) => board.swarm === swarm);
  const ratingIn = ({ name, swarm }: Place) => {
    const board = boardOf(swarm);
    return board && ratingOf(board, name);
  };
</script>

{#snippet found(places: readonly Place[], members: readonly Place[], onposts?: () => void)}
  <Places
    typed={words}
    {typedBefore}
    {places}
    {members}
    {swarm}
    {about}
    hrefOf={(place) => jump.hrefOf(place)}
    optionOf={(goal) => jump.optionOf(goal)}
    {onposts}
  />
{/snippet}

{#snippet runs(all: readonly Place[][], onposts?: () => void)}
  {#each all as run, at (at)}
    {const isMembers = $derived(run[0]?.kind === 'member')}
    {@render found(
      isMembers ? [] : run,
      isMembers ? run : [],
      at === all.length - 1 ? onposts : undefined,
    )}
  {/each}
{/snippet}

{#if hits.isOffline}
  {#if !hits.isTooOld}
    <p>{hits.isDropped ? 'The search starts when the connection is back' : hits.saysMissing[0]}</p>
  {/if}
  {@render found(places, [])}
{:else}
  {#if hasLine}
    <!-- It keeps its place, whoever answers when. -->
    <SearchLine texts={hits.lines} />
  {/if}
  {@render found(places, members, runsAbove.length ? undefined : showPosts)}
  {@render runs(runsAbove, showPosts)}
  {#if apart}
    <!-- Below a row the sentence alone would be about the row. -->
    {#if isHeadless && (hasRows || apart.head !== words)}<h2 class="word">{apart.head}</h2>{/if}
    <p role="status">
      {#if hits.saysMissing.length && !hasRows}
        <span>{apart.line},</span> <span>but {hits.saysMissing[0]}</span>
      {:else}
        {apart.line}
      {/if}
    </p>
  {/if}
  {#each stands?.groups ?? [] as { name, rows: some } (name)}
    {#if name}<h2>{name}</h2>{/if}
    {@render rows(some, name || (stands?.typed ?? words), typedBefore !== null)}
  {/each}
  {#each near as place (`${place.kind} ${place.swarm} ${place.name}`)}
    <Near
      swarm={place.swarm}
      source={{ type: place.kind === 'member' ? 'author' : 'topic', name: place.name }}
      rating={place.kind === 'member' ? ratingIn(place) : null}
      isPlaced={searched.isInAll}
    />
  {/each}
  {@render runs(runsBelow)}
{/if}

<style>
  .word {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* The second half stands whole on the next line if it has no room. */
  p > span {
    display: inline-block;
  }
</style>
