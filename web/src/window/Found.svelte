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
    /** The field stands in the place of the head, so the head stands here. */
    isAtHead: boolean;
    /** `isOld`: for the letters before, and the field does not lead there. */
    rows: Snippet<[some: readonly PlacedRow[], searched: string, isOld: boolean]>;
  };
  let { hits, swarm, isAtHead, rows }: Props = $props();

  const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const countOf = ({ length }: readonly string[]) =>
    `${NUMBERS[length - 1] ?? length} ${length === 1 ? 'swarm' : 'swarms'}`;
  /** By name, unless they are too many, and last counted. */
  const formsOf = (names: readonly string[]) =>
    names.length > 2 ? [countOf(names)] : [names.join(' and '), countOf(names)];

  const { stands, words, jump, about, searched } = $derived(hits);
  const list = $derived(jump.list);
  const apart = $derived(stands?.isSaid ? stands.apart : null);
  const places = $derived(list?.places ?? []);
  const members = $derived(stands?.members ?? []);
  const typedBefore = $derived(stands?.isOld ? stands.typed : null);
  const hasRows = $derived(places.length + members.length > 0);
  /** With several swarms one of them can always be late, and places stand there with the letter. So the line
   * has its place from the first one on, or it would push them down. Where nothing stands below it, the
   * sentence of `apart` takes that place and says both. */
  const hasLine = $derived(searched.names.length > 1 && (hasRows || !apart));
  /** Never why: that stands at the side. */
  const missing = $derived.by(() => {
    const names = stands?.missing ?? hits.missing;
    if (names.length === 0) return [];
    const verb = names.length === 1 ? "wasn't" : "weren't";
    return formsOf(names).map((who) => `${who} ${verb} searched`);
  });
  /** The first one that has room. What will not come any more is said before what still may. */
  const lines = $derived.by(() => {
    const owing = stands?.owing ?? [];
    const still = owing.length ? formsOf(owing) : [];
    if (!missing.length) return still.map((who) => `Still searching ${who}`);
    // The name of a swarm keeps its small letter.
    const said = missing.map((form, at) => (at === missing.length - 1 ? capital(form) : form));
    return still.length ? [`${said[0]}, still searching ${still[0]}`, ...said] : said;
  });
  const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  const near = $derived([
    ...(apart ? (stands?.others ?? []) : []),
    ...(apart ? (stands?.near ?? []) : []).map(({ board, topic }) => ({
      kind: 'topic' as const,
      name: topic.name,
      swarm: board.swarm,
    })),
  ]);
  /** In the order in which they came, for so the arrows go through them. */
  const lateRuns = $derived(
    (list?.late ?? []).reduce<Place[][]>((runs, place) => {
      const last = runs.at(-1);
      const isNext = last && (last[0]?.kind === 'member') === (place.kind === 'member');
      return isNext ? [...runs.slice(0, -1), [...last, place]] : [...runs, [place]];
    }, []),
  );
  const boardOf = (swarm: string) => searched.boards.find((board) => board.swarm === swarm);
  const ratingIn = ({ name, swarm }: Place) => {
    const board = boardOf(swarm);
    return board && ratingOf(board, name);
  };
</script>

{#snippet found(places: readonly Place[], members: readonly Place[])}
  <Places
    typed={words}
    {typedBefore}
    {places}
    {members}
    {swarm}
    {about}
    hrefOf={(place) => jump.hrefOf(place)}
    optionOf={(goal) => jump.optionOf(goal)}
  />
{/snippet}

{#if hits.isOffline}
  {#if !hits.isTooOld}
    <p>{hits.isDropped ? 'The search starts when the connection is back' : missing[0]}</p>
  {/if}
  {@render found(places, [])}
{:else}
  {#if hasLine}
    <!-- It keeps its place, whoever answers when. -->
    <SearchLine texts={lines} />
  {/if}
  {@render found(places, members)}
  {#if apart}
    {#if isAtHead && apart.head !== words}<h2>{apart.head}</h2>{/if}
    <p role="status">
      {#if missing.length && !hasRows}
        <span>{apart.line},</span> <span>but {missing[0]}</span>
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
  {#each lateRuns as run, at (at)}
    {#if run[0]?.kind === 'member'}{@render found([], run)}{:else}{@render found(run, [])}{/if}
  {/each}
{/if}

<style>
  /* The second half stands whole on the next line if it has no room. */
  p > span {
    display: inline-block;
  }
</style>
