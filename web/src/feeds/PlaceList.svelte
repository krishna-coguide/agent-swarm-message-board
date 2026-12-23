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
  import { wayToHers } from '../somebody/wayToHers';
  import Orders from '../window/Orders.svelte';
  import Row from '../window/Row.svelte';
  import Shelf from '../window/Shelf.svelte';
  import { Texts } from '../window/texts.svelte';
  import { broughtBy } from './brought';
  import EndLine from './EndLine.svelte';
  import OpenSentenceShown from './OpenSentence.svelte';
  import PlaceHead, { type Stands } from './PlaceHead.svelte';
  import type { OpenSentence } from './presses.svelte';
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
    /** While it is open it stands here, with what it would have brought. */
    sentence: OpenSentence | null;
    /** Out of it. */
    out: { label: string; go: () => void };
    onopen: (at: 'sentence' | 'plus' | 'more') => void;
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
    sentence,
    out,
    onopen,
    onbringback,
    letIn,
  }: Props = $props();

  const texts = $derived(new Texts(board));
  const { fresh: above, earlier: below } = $derived(reading);
  const looked = $derived(reading.before?.looked ?? null);
  const since = $derived(typeof looked === 'number' ? { at: looked } : looked);
  let isFreshBelow = $state(false);
  /** Where she came from, for the phone. It stays while a post covers the list. */
  const way = untrack(() => wayToHers(board.me) ?? wayBack(board.swarm));

  /** The whole feed in the other order: without the line, for it says nothing of what is new. */
  const best = $derived.by(() => {
    const { isChosen, isRefused, items } = reading.best;
    return isChosen && !isRefused ? (items?.flatMap((item) => board.row(item) ?? []) ?? []) : null;
  });

  let stood: readonly RowOf[] | null = null;
  let wasOpen = $state(false);
  /** Below the open sentence. Until there is an answer, what stood there stays. */
  const tried = $derived.by(() => {
    if (!sentence) return (stood = null);
    const { rows } = sentence.shaping;
    if (Array.isArray(rows)) stood = rows;
    stood ??= untrack(() => best ?? [...(above ?? []), ...below]);
    return stood.map((row) => board.row(row.listed.item) ?? row);
  });
  /** It has ended, or this row would leave with the word under her hand, or has no word any more and only
   * waits for the answer. */
  function isPale(row: RowOf): boolean {
    if (!sentence) return false;
    const { isEnded, leaving, wants } = sentence.shaping;
    if (isEnded || leaving.includes(row.listed.item)) return true;
    return !wants.everything && broughtBy(wants, row) === null;
  }
  // Of the sentence that is open, or else of the list.
  const follows = $derived(sentence?.shaping.wants ?? reading.follows);

  function choose(isBest: boolean): void {
    choice.places[isBest ? bestKeyOf(view) : keyOf(view)] = 0;
    reading.choose(isBest);
  }

  const placedOpen = $derived(open === null ? null : { board, item: open });
  const openPost = $derived(postOf(placedOpen)?.item ?? null);
  const lit = $derived.by(() => {
    const shown = tried ?? best ?? [...(above ?? []), ...below];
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

  let opened = $state<OpenSentenceShown>();
  export function toSentence(): void {
    opened?.focus();
  }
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
    takesFocus={wasOpen}
    onopen={(at) => {
      wasOpen = true;
      onopen(at);
    }}
    {onbringback}
  />
{/snippet}

{#if sentence}
  <OpenSentenceShown
    bind:this={opened}
    shaping={sentence.shaping}
    offered={sentence.offered}
    name={nameOf(view)}
    back={out}
    beside={offline}
    foot={late}
    {open}
    openedAt={(name) => {
      const at = board.lastOpened(name)?.looked;
      return typeof at === 'number' ? at / 1000 : null;
    }}
    onleave={out.go}
  >
    {@render group(tried ?? [])}
  </OpenSentenceShown>
{:else}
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
{/if}

{#snippet offline()}<Offline {board} />{/snippet}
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
      brought={broughtBy(follows, row)}
      isPale={isPale(row)}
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
    {#if !reading.hasLine && above.length === 0}
      <p class={{ unseen: reading.waiting !== 0 }}>Nothing here yet.</p>
    {/if}
    {#if reading.isWhole}
      <EndLine
        {since}
        hasNew={above.length > 0}
        isWaiting={reading.waiting !== 0}
        hasEarlier={reading.hasEarlier}
        isRefused={reading.isEarlierRefused}
        onearlier={() => reading.showEarlier()}
      />
    {/if}
    {#if below.length > 0}<div class="below">{@render group(below)}</div>{/if}
  {/if}
{/snippet}

<style>
  .unseen {
    visibility: hidden;
  }

  /* As far from the line as the last new row. */
  .below {
    padding-top: 18px;
  }
</style>
