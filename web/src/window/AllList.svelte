<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board, PlacedRow } from '../board/board';
  import type { LiveTogether } from '../board/together.svelte';
  import Herself from '../frame/Herself.svelte';
  import NewPostLink from '../parts/NewPostLink.svelte';
  import Offline from '../parts/Offline.svelte';
  import { begunIn } from '../parts/said';
  import { besideAll } from '../router';
  import { isUnread } from './choice.svelte';
  import type { Common } from './common.svelte';
  import Fresh from './Fresh.svelte';
  import { isSame, type Placed } from './gathered.svelte';
  import Row from './Row.svelte';
  import Shelf from './Shelf.svelte';
  import { Texts } from './texts.svelte';

  type Props = {
    together: LiveTogether;
    common: Common;
    /** Of the swarm she was in last. */
    at: Board;
    open: Placed | null;
    /** The reply to it is being written: there the text stands in its field. */
    isTouched: boolean;
    letIn: () => void;
  };
  let { together, common, at, open, isTouched, letIn }: Props = $props();

  const feed = $derived(together.list({ type: 'swarm' }, ''));
  const { gathered } = $derived(common);
  const { groups } = $derived(gathered);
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
    const rows = groups ? [...groups.calls, ...groups.each, ...groups.rest] : [];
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

  let shelf = $state<Shelf>();
  export function toTop(): void {
    shelf?.toTop();
  }
</script>

{#snippet beside()}
  {#if groups && feed.waiting && offlineSince === null}
    <Fresh waiting={feed.waiting} {letIn} />
  {/if}
  <Offline board={{ offlineSince, isOutdated: together.isTooOld }} />
  <NewPostLink swarm={at.swarm} isPale={!groups} />
  <Herself />
{/snippet}

<Shelf
  bind:this={shelf}
  name="Feed"
  {beside}
  isSearch={false}
  places={common.places}
  place="all"
  end={groups && feed.hasMore ? feed.rows?.length : null}
  more={() => feed.more()}
  children={groups ? rows : null}
/>

{#snippet group(some: readonly PlacedRow[], isLead: boolean)}
  {#each some as one (`${one.board.swarm} ${one.row.listed.item}`)}
    {const { board, row } = $derived(one)}
    {const { item } = $derived(row.listed)}
    <!-- While she writes, her words stand in the field. -->
    {const isInField = $derived(isTouched && isOneOf(one, [open, openPost]))}
    <Row
      {row}
      href={besideAll(board.swarm, item)}
      me={board.me}
      swarm={board.swarm}
      words=""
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

{#snippet rows()}
  {#if groups}
    {#if groups.calls.length}
      <h2>For you</h2>
      {@render group(groups.calls, true)}
    {/if}
    {#if groups.each.length}
      <h2>From each swarm</h2>
      {@render group(groups.each, false)}
      {#if groups.further}
        <button class="further" onclick={() => (gathered.isWhole = true)}>
          {groups.further} more
        </button>
      {/if}
    {/if}
    {#if groups.rest.length}
      {#if groups.calls.length || groups.each.length}<h2>Newest</h2>{/if}
      {@render group(groups.rest, false)}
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
