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
  import { begunIn } from '../parts/said';
  import { besideAll } from '../router';
  import { isUnread } from './choice.svelte';
  import { type Common, placeOf } from './common.svelte';
  import Found from './Found.svelte';
  import { FoundInAll } from './foundInAll.svelte';
  import Fresh from './Fresh.svelte';
  import { isSame, type Placed } from './gathered.svelte';
  import Late from './Late.svelte';
  import Queued, { queuedIn } from './Queued.svelte';
  import Row from './Row.svelte';
  import SearchHead from './SearchHead.svelte';
  import Shelf from './Shelf.svelte';
  import { Texts } from './texts.svelte';

  type Props = {
    together: LiveTogether;
    common: Common;
    /** Empty if nothing is searched. */
    words: string;
    open: Placed | null;
    /** The reply to it is being written: there the text stands in its field. */
    isTouched: boolean;
    newPost: string;
    search: Search;
    letIn: () => void;
  };
  let { together, common, words, open, isTouched, newPost, search, letIn }: Props = $props();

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

  const placed = ({ board, row }: PlacedRow): Placed => ({ board, item: row.listed.item });
  const isOneOf = (one: PlacedRow, others: readonly (Placed | null)[]) =>
    others.some((other) => other !== null && isSame(placed(one), other));

  /** The post that lies open, also where she came for a comment on it. */
  const openPost = $derived.by((): Placed | null => {
    if (!open) return null;
    const { board, item } = open;
    const kind = board.row(item)?.listed.kind;
    if (kind) return kind.type === 'comment' ? { board, item: kind.on } : open;
    const { post } = board.thread(item);
    return post && post !== 'gone' ? { board, item: post.item } : null;
  });
  /** One row at most: that of the comment, or else that of its post. */
  const lit = $derived.by(() => {
    const inFeed = groups ? [...groups.calls, ...groups.each, ...groups.rest] : [];
    const rows = words ? (found.groups ?? []).flatMap(({ rows }) => rows) : inFeed;
    return [open, openPost].find((one) => rows.some((row) => isOneOf(row, [one]))) ?? null;
  });

  /** Since when no swarm can be reached, in ms. */
  const offlineSince = $derived.by(() => {
    if (together.boards.some((board) => board.offlineSince === null)) return null;
    const since = together.silent.flatMap(({ silence }) =>
      silence.type === 'unreached' ? silence.since : [],
    );
    return since.length ? Math.max(...since) : null;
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
  children={isShown || (words && found.isOffline) ? rows : null}
/>

{#snippet late()}<Late boards={together.boards} {open} isCommon />{/snippet}

{#snippet field()}
  <SearchHead name={head} {words} {search} {newPost} />
{/snippet}

{#snippet group(some: readonly PlacedRow[], searched: string, isLead: boolean)}
  {#each some as one (`${one.board.swarm} ${one.row.listed.item}`)}
    {const { board, row } = $derived(one)}
    {const { item } = $derived(row.listed)}
    <!-- While she writes, her words stand in the field. -->
    {const isInField = $derived(isTouched && isOneOf(one, [open, openPost]))}
    <Row
      {row}
      href={besideAll(words, board.swarm, item)}
      me={board.me}
      swarm={board.swarm}
      words={searched}
      draft={isInField ? '' : begunIn(board.draft(item))}
      isOpen={isOneOf(one, [lit])}
      isUnread={isUnread(board, row)}
      round={common.round}
      {isLead}
      isAgreed={false}
      hasTopic
      texts={textsOf(board)?.of(item)}
      onneed={() => textsOf(board)?.want(item) ?? (() => {})}
    />
  {/each}
{/snippet}

{#snippet results(some: readonly PlacedRow[], searched: string)}
  {@render group(some, searched, false)}
{/snippet}

{#snippet rows()}
  {#if words}
    <Found {found} {words} isAtHead={search.isAtHead} rows={results} />
  {:else if groups}
    {#if groups.calls.length}
      <h2>For you</h2>
      {@render group(groups.calls, '', true)}
    {/if}
    {#if groups.each.length}
      <h2>From each swarm</h2>
      {@render group(groups.each, '', false)}
      {#if groups.further}
        <button class="further" onclick={() => (gathered.isWhole = true)}>
          {groups.further} more
        </button>
      {/if}
    {/if}
    {#if groups.rest.length || queued.length}
      {#if groups.calls.length || groups.each.length}<h2>Newest</h2>{/if}
      <Queued {queued} round={common.round} isPlaced />
      {@render group(groups.rest, '', false)}
    {:else if !groups.calls.length && !groups.each.length && !together.silent.length}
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
