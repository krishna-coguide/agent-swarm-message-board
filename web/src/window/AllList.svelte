<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { PlacedRow } from '../board/board';
  import type { LiveTogether } from '../board/together.svelte';
  import type { Search } from '../frame/Frame.svelte';
  import Herself from '../frame/Herself.svelte';
  import NewPostLink from '../parts/NewPostLink.svelte';
  import { besideAll } from '../router';
  import type { SigningOut } from '../signOut';
  import { offlineSinceIn, outIn } from '../silent';
  import { isUnheard, Standing } from '../unheard/standing.svelte';
  import Unheard from '../unheard/Unheard.svelte';
  import { woven } from '../unheard/woven';
  import { BEST_PLACE, type Common, isAwaited, placeOf } from './common.svelte';
  import Found from './Found.svelte';
  import Fresh from './Fresh.svelte';
  import { litAmong, type Placed } from './gathered.svelte';
  import { goalOf, type Hits } from './hits.svelte';
  import Late from './Late.svelte';
  import Orders from './Orders.svelte';
  import Queued, { queuedIn } from './Queued.svelte';
  import OfflineFoot from './OfflineFoot.svelte';
  import PlacedRows from './PlacedRows.svelte';
  import SearchHead from './SearchHead.svelte';
  import Shelf from './Shelf.svelte';
  import { textsIn } from './texts.svelte';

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
    isPhone: boolean;
    newPost: string;
    /** As in Orders. */
    firstFeedIn: string | null;
    search: Search;
    hits: Hits;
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
    isPhone,
    newPost,
    firstFeedIn,
    search,
    hits: found,
    letIn,
    signOutFrom,
  }: Props = $props();

  const { jump } = $derived(found);
  /** Null for a search that asks for no posts. */
  const list = $derived(words && !jump.asksPosts ? null : together.list({ type: 'swarm' }, words));
  const { gathered } = $derived(common);
  const { groups } = $derived(gathered);
  const queued = $derived(queuedIn(together.boards));
  const textsOf = $derived(textsIn(together.boards));

  // Looked at also under Newest: else it would only be made after the press on Best, and what was let in
  // before would change it under her eyes. But not before the page stands: a swarm answers one question
  // after the other.
  const best = $derived(words || !groups ? null : together.best);
  const ranked = $derived(best?.rows ?? null);
  const orderNow = $derived(best?.order ?? null);
  const isHeld = $derived(common.heldOver !== null && common.heldOver === orderNow);
  /** The order on view. */
  const isBest = $derived(best !== null && common.isBest && !isHeld);
  const long = $derived(isBest ? (groups?.below(ranked ?? []) ?? []) : (groups?.rest ?? []));
  // Counted is the whole list, and the way back to Newest stays: what stands above changes.
  const hasOrders = $derived((list?.rows?.length ?? 0) > (common.isBest ? 0 : 1));

  const lit = $derived.by(() => {
    const inFeed = groups ? [...groups.calls, ...groups.each, ...long] : [];
    return litAmong(
      words ? (found.stands?.groups ?? []).flatMap(({ rows }) => rows) : inFeed,
      open,
    );
  });

  const offlineSince = $derived(offlineSinceIn(together));

  const isEmpty = $derived(
    groups !== null &&
      ![groups.calls, groups.each, groups.rest, queued].some((rows) => rows.length > 0),
  );
  const standing = new Standing(
    untrack(() => together),
    // Another order is another list too, once it is on view.
    () => (groups || isUnheard(together) ? `${common.round} ${common.isBest && !isHeld}` : null),
    () => isEmpty,
    () => offlineSince !== null || together.isTooOld,
  );
  const each = $derived(woven(groups?.each ?? [], groups?.further ?? 0, standing.rows));

  /** What stood there when she came, if another order was on its way then. */
  const foundOld = untrack(() => (best?.isComing ? orderNow : null));
  const isShown = $derived.by(() => {
    if (words) return found.stands !== null || Boolean(jump.list?.places.length);
    // Whoever comes to it does not see an order that is about to change, and without one her place in the
    // list would be lost. With no line it may never come.
    const isAwaitedHere = isBest && (!ranked || (foundOld !== null && foundOld === orderNow));
    if (isAwaitedHere && offlineSince === null) return false;
    if (isEmpty && !each.length) return !isAwaited(together, { type: 'swarm' });
    return groups !== null;
  });
  const head = $derived(words ? found.head : 'Feed');
  const hasCorner = $derived(words !== '' && search.isAtHead && found.keepsCorner);

  let isPressed = false;
  function choose(isChosen: boolean): void {
    if (isChosen === common.isBest) return;
    common.places[isChosen ? BEST_PLACE : placeOf('')] = 0;
    common.isBest = isChosen;
    common.heldOver = isChosen && best?.isComing ? orderNow : null;
    isPressed = common.heldOver !== null;
  }
  // An order that was held gives way long after the press. The list is drawn anew then, and the hand stays
  // on the word.
  $effect(() => {
    if (isHeld || !isPressed) return;
    isPressed = false;
    if (document.activeElement !== document.body) return;
    const pressed = document.querySelector<HTMLElement>('.order [aria-pressed="true"]');
    pressed?.focus({ preventScroll: true });
  });

  /** Null when nothing older comes. */
  const end = $derived.by(() => {
    const long = isBest ? best : list;
    return isShown && long?.hasMore ? (long.rows?.length ?? null) : null;
  });

  let shelf = $state<Shelf>();
  export function toTop(): void {
    shelf?.toTop();
  }
</script>

{#snippet fresh()}
  {const waiting = $derived(words ? found.waiting : (list?.waiting ?? 0))}
  {#if isShown && waiting && offlineSince === null}
    <Fresh {waiting} {letIn} />
  {/if}
{/snippet}

{#snippet beside()}
  {@render fresh()}
  <NewPostLink href={newPost} isPale={!isShown && !words} />
  {#if !words}<Herself />{/if}
{/snippet}

<Shelf
  bind:this={shelf}
  name={head}
  head={search.isAtHead ? field : undefined}
  {beside}
  corner={hasCorner ? fresh : undefined}
  isSearch={words !== ''}
  isAlone={!found.keepsLine}
  places={common.places}
  place={isBest ? BEST_PLACE : placeOf(words)}
  {open}
  {foot}
  {end}
  more={() => (isBest ? best : list)?.more()}
  jump={words ? jump : null}
  isComing={words !== '' && found.stands?.isOld !== false}
  isAwaited={found.isAwaited}
  children={isShown || (words ? found.isOffline : isUnheard(together)) ? rows : null}
/>

{#snippet foot()}
  <!-- In a search it stands below the field who was not searched, and with the list comes a row for each
    that is out by then. -->
  <OfflineFoot
    board={{ offlineSince, isOutdated: together.isTooOld }}
    out={words || !isShown ? [] : outIn(together, standing.rows)}
  />
  <Late boards={together.boards} {open} isCommon />
{/snippet}

{#snippet field()}
  <SearchHead name={head} {words} {search} {newPost} />
{/snippet}

{#snippet group(
  some: readonly PlacedRow[],
  searched: string,
  isLead: boolean,
  isLifted = false,
  isOld = true,
)}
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
    optionFor={isOld ? undefined : (one) => jump.optionOf(goalOf(one))}
    liftOf={(one) => (isLifted ? (best?.reasonFor(one) ?? null) : null)}
  />
{/snippet}

{#snippet results(some: readonly PlacedRow[], searched: string, isOld: boolean)}
  {@render group(some, searched, false, false, isOld)}
{/snippet}

{#snippet rows()}
  {#if words}
    <Found
      hits={found}
      swarm={null}
      isHeadless={search.isAtHead || (isPhone && found.keepsLine)}
      rows={results}
    />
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
    {#if long.length || queued.length || (common.isBest && hasOrders)}
      {#if hasOrders}
        <Orders
          chosen={common.isBest ? 'best' : 'newest'}
          canBest={common.isBest || Boolean(ranked?.length)}
          onchoose={choose}
          {firstFeedIn}
        />
      {:else if groups?.calls.length || each.length}
        <h2>Newest</h2>
      {/if}
      <Queued {queued} round={common.round} isPlaced />
      {@render group(long, '', false, isBest)}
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
