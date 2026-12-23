<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { PlacedRow } from '../board/board';
  import type { LiveTogether } from '../board/together.svelte';
  import Herself from '../frame/Herself.svelte';
  import NewPostLink from '../parts/NewPostLink.svelte';
  import type { SigningOut } from '../signOut';
  import { offlineSinceIn, outIn } from '../silent';
  import { isUnheard, Standing } from '../unheard/standing.svelte';
  import Unheard from '../unheard/Unheard.svelte';
  import { type CommonInbox, isAwaited, isNeverCalled } from './common.svelte';
  import Fresh from './Fresh.svelte';
  import { isSame, litAmong, type Placed, placedOf, rowsAt } from './gathered.svelte';
  import Late from './Late.svelte';
  import OfflineFoot from './OfflineFoot.svelte';
  import PlacedRows from './PlacedRows.svelte';
  import Shelf from './Shelf.svelte';
  import { textsIn } from './texts.svelte';

  type Props = {
    together: LiveTogether;
    inbox: CommonInbox;
    open: Placed | null;
    /** The reply to it is being written: there the text stands in its field. */
    isTouched: boolean;
    hrefOf: (swarm: string, item: number) => string;
    newPost: string;
    /** She looks at all swarms together. */
    isCommon: boolean;
    /** The swarm in which her own words are open. */
    kept: string | null;
    /** Where those of this swarm are seen. */
    keptOf: (swarm: string) => string;
    signOutFrom: (swarm: string) => SigningOut;
    letIn: () => void;
  };
  let {
    together,
    inbox,
    open,
    isTouched,
    hrefOf,
    newPost,
    isCommon,
    kept,
    keptOf,
    signOutFrom,
    letIn,
  }: Props = $props();

  const list = $derived(together.list({ type: 'inbox' }, ''));
  const isLoaded = $derived(list.rows !== null);
  const isEmpty = $derived(list.rows?.length === 0);
  const offlineSince = $derived(offlineSinceIn(together));
  const textsOf = $derived(textsIn(together.boards));

  const groups = $derived.by((): readonly { name: string; rows: readonly PlacedRow[] }[] | null => {
    if (!list.rows) return null;
    // Not only those that the list goes down to by now, and then they do not come a second time.
    const news = inbox.news.filter(({ board }) => together.boards.some((one) => one === board));
    const isEarlier = (one: PlacedRow) =>
      !news.some((other) => isSame(other, placedOf(one))) && !inbox.isWaiting(one);
    const found = [
      { name: 'New', rows: rowsAt(news) },
      { name: 'Earlier', rows: list.rows.filter(isEarlier) },
    ].filter(({ rows }) => rows.length);
    // "Earlier" stays also alone: it says that there is nothing new. "New" does not, unless older ones
    // follow further down or may still come: its name would push down what she reads.
    const isAlone = !inbox.mayGrow && !list.brought.some(isEarlier);
    return found.length === 1 && found[0]?.name === 'New' && isAlone
      ? [{ name: '', rows: found[0].rows }]
      : found;
  });
  let hasStood = false;
  /** From then on. An empty list is not known for a moment when a swarm comes in, and what says so may
   * not go meanwhile. */
  const isMade = $derived.by(() => {
    hasStood ||= isLoaded || isUnheard(together);
    return hasStood;
  });
  const standing = new Standing(
    untrack(() => together),
    () => (isMade ? inbox.round : null),
    () => isEmpty,
    () => offlineSince !== null || together.isTooOld,
  );
  const unheard = $derived(standing.rows);
  /** From its second day on such a row stands below what is new, if anything is. */
  const below = $derived(
    groups?.length && groups[0]?.name !== 'Earlier' ? unheard.filter(({ isOld }) => isOld) : [],
  );
  const above = $derived(unheard.filter((one) => !below.includes(one)));
  const isShown = $derived.by(() => {
    if (isEmpty && !unheard.length) return !isAwaited(together, { type: 'inbox' });
    return isMade && (isLoaded || unheard.length > 0);
  });
  const lit = $derived(litAmong(groups?.flatMap(({ rows }) => rows) ?? [], open));

  let shelf = $state<Shelf>();
  export function toTop(): void {
    shelf?.toTop();
  }
  /** Once it is drawn. */
  export async function toRow(href: string): Promise<void> {
    await tick();
    shelf?.toRow(href);
  }
</script>

{#snippet beside()}
  {#if groups && (inbox.waiting || inbox.waitingRead) && offlineSince === null}
    <Fresh waiting={inbox.waiting} waitingRead={inbox.waitingRead} {letIn} />
  {/if}
  <NewPostLink href={newPost} isPale={!isShown} />
  <Herself />
{/snippet}

<Shelf
  bind:this={shelf}
  name="Inbox"
  {beside}
  isSearch={false}
  places={inbox.places}
  place="inbox"
  {open}
  end={groups && list.hasMore ? list.rows?.length : null}
  more={() => list.more()}
  children={isShown ? rows : null}
  {foot}
/>

{#snippet foot()}
  <OfflineFoot
    board={{ offlineSince, isOutdated: together.isTooOld }}
    out={isShown ? outIn(together, unheard) : []}
  />
  <Late boards={together.boards} {open} {isCommon} />
{/snippet}

<!-- It is no call: it has no heading and counts in no number. -->
{#snippet why(some: typeof unheard)}
  {#each some as one (one.swarm)}
    <Unheard
      {one}
      href={keptOf(one.swarm)}
      isOpen={one.swarm === kept}
      signOut={signOutFrom(one.swarm)}
    />
  {/each}
{/snippet}

{#snippet rows()}
  {@render why(above)}
  {#each groups ?? [] as { name, rows } (name)}
    {#if name}<h2>{name}</h2>{/if}
    <PlacedRows
      {rows}
      {hrefOf}
      {open}
      {lit}
      {isTouched}
      round={inbox.round}
      {textsOf}
      isUnread={(one) => list.isNew(one)}
    />
    {#if name !== 'Earlier'}{@render why(below)}{/if}
  {:else}
    {#if isNeverCalled(together)}<p>Nobody has named you or answered you yet</p>{/if}
  {/each}
{/snippet}
