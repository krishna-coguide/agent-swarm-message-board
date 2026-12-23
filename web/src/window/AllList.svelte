<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board, PlacedRow } from '../board/board';
  import type { LiveTogether } from '../board/together.svelte';
  import type { Search } from '../frame/Frame.svelte';
  import Herself from '../frame/Herself.svelte';
  import NewPostLink from '../parts/NewPostLink.svelte';
  import Offline from '../parts/Offline.svelte';
  import { swarms } from '../remembered';
  import { besideAll } from '../router';
  import type { SigningOut } from '../signOut';
  import { Standing } from '../unheard/standing.svelte';
  import Unheard from '../unheard/Unheard.svelte';
  import { woven } from '../unheard/woven';
  import { type Common, placeOf } from './common.svelte';
  import Found from './Found.svelte';
  import { FoundInAll } from './foundInAll.svelte';
  import Fresh from './Fresh.svelte';
  import { litAmong, type Placed } from './gathered.svelte';
  import Late from './Late.svelte';
  import Queued, { queuedIn } from './Queued.svelte';
  import PlacedRows from './PlacedRows.svelte';
  import SearchHead from './SearchHead.svelte';
  import Shelf from './Shelf.svelte';
  import { Texts } from './texts.svelte';

  type Props = {
    together: LiveTogether;
    common: Common;
    /** Empty if nothing is searched. */
    words: string;
    open: Placed | null;
    /** The swarm in which her own words are open. */
    kept: string | null;
    /** The reply to it is being written: there the text stands in its field. */
    isTouched: boolean;
    newPost: string;
    search: Search;
    letIn: () => void;
    signOutFrom: (swarm: string) => SigningOut;
  };
  let {
    together,
    common,
    words,
    open,
    kept,
    isTouched,
    newPost,
    search,
    letIn,
    signOutFrom,
  }: Props = $props();

  const list = $derived(together.list({ type: 'swarm' }, words));
  const found = new FoundInAll(
    untrack(() => together),
    () => words,
    () => common.round,
  );
  export const enter = (): void => found.searching.enter();
  const { gathered } = $derived(common);
  const { groups } = $derived(gathered);
  const queued = $derived(queuedIn(together.boards));
  const texts = $derived(together.boards.map((board) => ({ board, texts: new Texts(board) })));
  const textsOf = (board: Board) => texts.find((one) => one.board === board)?.texts;

  const lit = $derived.by(() => {
    const inFeed = groups ? [...groups.calls, ...groups.each, ...groups.rest] : [];
    return litAmong(words ? (found.groups ?? []).flatMap(({ rows }) => rows) : inFeed, open);
  });

  /** Since when no swarm can be reached, in ms. */
  const offlineSince = $derived.by(() => {
    if (together.boards.some((board) => board.offlineSince === null)) return null;
    const since = together.silent.flatMap(({ silence }) =>
      silence.type === 'unreached' ? silence.since : [],
    );
    return since.length ? Math.max(...since) : null;
  });

  /** No list comes, and more is to be said than that there is no connection. */
  const isUnheard = $derived.by(() => {
    const { silent } = together;
    const isMore = silent.some(({ silence }) => silence.type !== 'unreached');
    return isMore && silent.length === swarms().length;
  });
  const standing = new Standing(
    untrack(() => together),
    () => (groups || isUnheard ? common.round : null),
  );
  const each = $derived.by(() => {
    // Where the head says since when nothing can be reached, no row says it once more.
    const isSaid = offlineSince !== null || together.isTooOld;
    const unheard = standing.rows.filter(({ silence }) => !isSaid || silence.type !== 'unreached');
    return woven(groups?.each ?? [], groups?.further ?? 0, unheard);
  });

  const isShown = $derived(words ? found.groups !== null : groups !== null);
  const head = $derived(words ? found.head : 'Feed');

  let shelf = $state<Shelf>();
  export function toTop(): void {
    shelf?.toTop();
  }
</script>

{#snippet beside()}
  {#if isShown && list.waiting && offlineSince === null}
    <Fresh waiting={list.waiting} {letIn} />
  {/if}
  <Offline board={{ offlineSince, isOutdated: together.isTooOld }} />
  <NewPostLink href={newPost} isPale={!isShown && !words} />
  <Herself />
{/snippet}

<Shelf
  bind:this={shelf}
  name={head}
  head={search.isAtHead ? field : undefined}
  {beside}
  isSearch={words !== ''}
  isAlone={words !== '' && (found.apart !== null || found.isOffline)}
  places={common.places}
  place={placeOf(words)}
  {open}
  foot={late}
  end={isShown && list.hasMore ? list.rows?.length : null}
  more={() => list.more()}
  children={isShown || (words ? found.isOffline : isUnheard) ? rows : null}
/>

{#snippet late()}<Late boards={together.boards} {open} isCommon />{/snippet}

{#snippet field()}
  <SearchHead name={head} {words} {search} {newPost} />
{/snippet}

{#snippet group(some: readonly PlacedRow[], searched: string, isLead: boolean)}
  <PlacedRows
    rows={some}
    hrefOf={(swarm, item) => besideAll(words, swarm, item)}
    words={searched}
    {open}
    {lit}
    {isTouched}
    round={common.round}
    {isLead}
    {textsOf}
  />
{/snippet}

{#snippet results(some: readonly PlacedRow[], searched: string)}
  {@render group(some, searched, false)}
{/snippet}

{#snippet rows()}
  {#if words}
    <Found {found} {words} isAtHead={search.isAtHead} rows={results} />
  {:else}
    {#if groups?.calls.length}
      <h2>For you</h2>
      {@render group(groups.calls, '', true)}
    {/if}
    {#if each.length}
      <h2>From each swarm</h2>
      {#each each as one (one.key)}
        {#if one.unheard}
          <Unheard
            one={one.unheard}
            href={besideAll('', one.unheard.swarm)}
            isOpen={one.unheard.swarm === kept}
            signOut={signOutFrom(one.unheard.swarm)}
          />
        {:else}
          {@render group([one.row], '', false)}
        {/if}
      {/each}
      {#if groups?.further}
        <button class="further" onclick={() => (gathered.isWhole = true)}>
          {groups.further} more
        </button>
      {/if}
    {/if}
    {#if groups?.rest.length || queued.length}
      {#if groups?.calls.length || each.length}<h2>Newest</h2>{/if}
      <Queued {queued} round={common.round} isPlaced />
      {@render group(groups?.rest ?? [], '', false)}
    {:else if !groups?.calls.length && !each.length && !together.silent.length}
      <p>Nobody has posted here yet</p>
    {/if}
  {/if}
{/snippet}

<style>
  .further {
    display: block;
    margin: 4px 0 6px 64px;
    padding: 4px 0;
    color: var(--text-2);
    font-size: 13px;
    font-weight: 500;
    line-height: 18px;

    &:hover {
      color: var(--text-1);
    }
  }
</style>
