<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board } from '../board/board';
  import Offline from '../parts/Offline.svelte';
  import { begunIn } from '../parts/said';
  import { addressOf, type View } from '../router';
  import type { Row as RowOf } from '../wire';
  import { type Choice, isUnread, keyOf } from '../window/choice.svelte';
  import Fresh from '../window/Fresh.svelte';
  import Late from '../window/Late.svelte';
  import { nameOf } from '../window/List.svelte';
  import { wayBack } from '../somebody/way';
  import Row from '../window/Row.svelte';
  import Shelf from '../window/Shelf.svelte';
  import { Texts } from '../window/texts.svelte';
  import EndLine from './EndLine.svelte';
  import PlaceHead, { type Stands } from './PlaceHead.svelte';
  import type { Reading } from './reading.svelte';

  type Props = {
    board: Board;
    /** Of all her swarms. */
    boards: readonly Board[];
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

  const openPost = $derived.by(() => {
    if (open === null) return null;
    const kind = board.row(open)?.listed.kind;
    if (kind) return kind.type === 'comment' ? kind.on : open;
    const { post } = board.thread(open);
    return post && post !== 'gone' ? post.item : null;
  });
  /** One row at most: that of the comment, or else that of its post. */
  const lit = $derived.by(() => {
    const items = [...(above ?? []), ...below].map(({ listed }) => listed.item);
    return [open, openPost].find((item) => item !== null && items.includes(item)) ?? null;
  });

  let shelf = $state<Shelf>();
  export function toTop(): void {
    shelf?.toTop();
  }
</script>

{#snippet fresh()}
  {#if above && reading.waiting && board.offlineSince === null}
    <Fresh waiting={reading.waiting} {letIn} />
  {/if}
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
  place={keyOf(view)}
  {open}
  end={reading.end}
  more={() => reading.more()}
  children={above ? rows : null}
  foot={late}
/>

{#snippet beside()}{/snippet}
{#snippet late()}<Late {boards} open={open === null ? null : { board, item: open }} />{/snippet}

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
      texts={texts.of(item)}
      onneed={() => texts.want(item)}
    />
  {/each}
{/snippet}

{#snippet rows()}
  {#if above}
    {#if isFreshBelow}<div class="fresh">{@render fresh()}</div>{/if}
    {@render group(above)}
    {#if !reading.hasLine && above.length === 0}<p>Nothing here yet.</p>{/if}
    {#if reading.isWhole}
      <EndLine
        {since}
        hasNew={above.length > 0}
        hasEarlier={reading.hasEarlier}
        isEnded={reading.isEnded}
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

  .fresh {
    display: flex;
    justify-content: flex-end;
    padding-right: 18px;
  }
</style>
