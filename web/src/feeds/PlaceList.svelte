<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board } from '../board/board';
  import Offline from '../parts/Offline.svelte';
  import { begunIn } from '../parts/said';
  import { addressOf, type View } from '../router';
  import type { Row as RowOf } from '../wire';
  import { bestKeyOf, type Choice, isUnread, keyOf } from '../window/choice.svelte';
  import Fresh from '../window/Fresh.svelte';
  import { litAmong, postOf } from '../window/gathered.svelte';
  import Late from '../window/Late.svelte';
  import { nameOf } from '../window/List.svelte';
  import { wayBack } from '../somebody/way';
  import Orders from '../window/Orders.svelte';
  import Row from '../window/Row.svelte';
  import Shelf from '../window/Shelf.svelte';
  import { Texts } from '../window/texts.svelte';
  import { broughtBy } from './brought';
  import EndLine from './EndLine.svelte';
  import PlaceHead, { type Stands } from './PlaceHead.svelte';
  import type { Reading } from './reading.svelte';

  type Props = {
    board: Board;
    /** Of all her swarms. */
    boards: readonly Board[];
    isPhone: boolean;
    choice: Choice;
    reading: Reading;
    view: View;
    /** What is really open. */
    open: number | null;
    /** The reply to it is being written: there the text stands in its field. */
    isTouched: boolean;
    newPost: string;
    stands: Stands;
    onbringback: () => void;
    letIn: () => void;
  };
  let {
    board,
    boards,
    isPhone,
    choice,
    reading,
    view,
    open,
    isTouched,
    newPost,
    stands,
    onbringback,
    letIn,
  }: Props = $props();

  const texts = $derived(new Texts(board));
  const { fresh: above, earlier: below } = $derived(reading);
  const looked = $derived(reading.before?.looked ?? null);
  const since = $derived(typeof looked === 'number' ? { at: looked } : looked);
  let isFreshBelow = $state(false);
  /** Where she came from, for the phone. It stays while a post covers the list. */
  const way = untrack(() => wayBack(board.swarm));

  /** The whole feed in the other order: without the line, for it says nothing of what is new. */
  const best = $derived.by(() => {
    const { isChosen, isRefused, items } = reading.best;
    return isChosen && !isRefused ? (items?.flatMap((item) => board.row(item) ?? []) ?? []) : null;
  });
  function choose(isBest: boolean): void {
    choice.places[isBest ? bestKeyOf(view) : keyOf(view)] = 0;
    reading.choose(isBest);
  }

  const placedOpen = $derived(open === null ? null : { board, item: open });
  const openPost = $derived(postOf(placedOpen)?.item ?? null);
  const lit = $derived.by(() => {
    const shown = best ?? [...(above ?? []), ...below];
    return litAmong(
      shown.map((row) => ({ board, row })),
      placedOpen,
    )?.item;
  });

  const hasNews = $derived(above !== null && reading.waiting !== 0 && board.offlineSince === null);
  /** On the phone it would lie right above the plus of the sentence, so it stands beside Newest and Best. */
  const isNearThumb = $derived(
    hasNews && isPhone && reading.name !== 'following' && reading.hasOrders,
  );

  let shelf = $state<Shelf>();
  export function toTop(): void {
    shelf?.toTop();
  }
</script>

{#snippet news()}
  {#if hasNews}<Fresh waiting={reading.waiting} {letIn} />{/if}
{/snippet}
{#snippet fresh()}
  {#if !isNearThumb}{@render news()}{/if}
  <Offline {board} />
{/snippet}

{#snippet head()}
  <PlaceHead
    name={nameOf(view)}
    follows={reading.follows}
    back={way}
    {newPost}
    {fresh}
    bind:isFreshBelow
    {stands}
    onopen={() => {}}
    {onbringback}
  />
{/snippet}

<Shelf
  bind:this={shelf}
  name={nameOf(view)}
  {beside}
  {head}
  isSearch={false}
  places={choice.places}
  place={best ? bestKeyOf(view) : keyOf(view)}
  {open}
  end={best ? reading.best.next : reading.end}
  more={() => void (best ? reading.best.more() : reading.more())}
  children={above ? rows : null}
  foot={late}
/>

{#snippet beside()}{/snippet}
{#snippet late()}<Late {boards} open={placedOpen} />{/snippet}

{#snippet group(some: readonly RowOf[])}
  {#each some as row (row.listed.item)}
    {const { item } = $derived(row.listed)}
    <!-- While she writes, her words stand in the field. -->
    {const isInField = $derived(isTouched && (item === open || item === openPost))}
    <Row
      {row}
      href={addressOf(board.swarm, { ...view, item })}
      me={board.me}
      words=""
      draft={isInField ? '' : begunIn(board.draft(item))}
      isOpen={item === lit}
      isUnread={isUnread(board, row)}
      round={choice.round}
      isLead={false}
      isAgreed={false}
      hasTopic
      brought={broughtBy(reading.follows, row)}
      texts={texts.of(item)}
      onneed={() => texts.want(item)}
    />
  {/each}
{/snippet}

{#snippet rows()}
  {#if reading.hasOrders}
    <Orders
      chosen={best ? 'best' : 'newest'}
      canBest={reading.best.items !== null}
      isLow={isFreshBelow}
      onchoose={choose}
    >
      {#if isFreshBelow}{@render fresh()}{/if}
      {#if isNearThumb}{@render news()}{/if}
    </Orders>
  {:else if isFreshBelow}
    <Orders chosen={null}>{@render fresh()}</Orders>
  {/if}
  {#if best}
    {@render group(best)}
  {:else if above}
    {@render group(above)}
    {#if !reading.hasLine && above.length === 0}<p>Nothing here yet.</p>{/if}
    {#if reading.isWhole}
      <EndLine
        {since}
        hasNew={above.length > 0}
        hasEarlier={reading.hasEarlier}
        isRefused={reading.isEarlierRefused}
        onearlier={() => reading.showEarlier()}
      />
    {/if}
    {#if below.length > 0}<div class="below">{@render group(below)}</div>{/if}
  {/if}
{/snippet}

<style>
  /* As far from the line as the last new row. */
  .below {
    padding-top: 18px;
  }
</style>
