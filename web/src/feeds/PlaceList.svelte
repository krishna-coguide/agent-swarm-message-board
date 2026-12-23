<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { Board } from '../board/board';
  import { followedIn, isTwice } from '../frame/followed';
  import { FOLLOWING } from '../frame/leads';
  import type { Swarm } from '../frame/swarm';
  import type { Width } from '../frame/width';
  import { getNow } from '../parts/clock.svelte';
  import BackLine from '../parts/BackLine.svelte';
  import Offline from '../parts/Offline.svelte';
  import { begunIn } from '../parts/said';
  import { addressOf, type View } from '../router';
  import type { Follows, Row as RowOf } from '../wire';
  import { bestKeyOf, type Choice, isUnread, keyOf } from '../window/choice.svelte';
  import Fresh from '../window/Fresh.svelte';
  import { litAmong, postOf } from '../window/gathered.svelte';
  import Late from '../window/Late.svelte';
  import { nameOf } from '../window/List.svelte';
  import type { WayBack } from '../somebody/way';
  import Orders from '../window/Orders.svelte';
  import Row from '../window/Row.svelte';
  import Shelf from '../window/Shelf.svelte';
  import { Texts } from '../window/texts.svelte';
  import { broughtBy } from './brought';
  import { byLastHeard } from './choices';
  import EndLine from './EndLine.svelte';
  import OpenSentenceShown from './OpenSentence.svelte';
  import { isNothing, NOTHING } from './parts';
  import PlaceHead, { type Stands } from './PlaceHead.svelte';
  import type { OpenSentence } from './presses.svelte';
  import type { Reading } from './reading.svelte';
  import { isMany } from './sentence';
  import { type Moment, smallLineOf } from './smallLine';
  import SmallLine from './SmallLine.svelte';
  import Whose from './Whose.svelte';

  type Props = {
    board: Board;
    /** Of all her swarms. */
    boards: readonly Board[];
    swarms: readonly Swarm[];
    width: Width;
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
    out: WayBack;
    /** All she follows: the sentence is what the place is. */
    isFollowing: boolean;
    /** Twenty feeds with a name, and nothing followed: only by ending one she has room. */
    isCrowded: boolean;
    /** No list lies behind the open sentence. */
    isAlone: boolean;
    /** The list stays whole below the open sentence. */
    isLiving: boolean;
    /** Where she came from, for the phone. */
    way: WayBack;
    /** `shown`: her words as they stand there. */
    onopen: (at: 'sentence' | 'plus' | 'more', shown: Follows) => void;
    onbringback: () => void;
    letIn: () => void;
  };
  let {
    board,
    boards,
    swarms,
    width,
    choice,
    reading,
    view,
    open,
    isTouched,
    newPost,
    stands,
    sentence,
    out,
    isFollowing,
    isCrowded,
    isAlone,
    isLiving,
    way,
    onopen,
    onbringback,
    letIn,
  }: Props = $props();

  const isPhone = $derived(width === 'phone');
  /** With one swarm the page says it everywhere else. */
  const among = $derived(isFollowing && swarms.length > 1 ? { swarm: board.swarm, swarms } : null);
  // Decided once every swarm that is heard has said which feeds she has there: one that is made while she
  // reads would move the rows under her eyes. It remembers that itself, as `first` in Place does: a swarm
  // she enters meanwhile has not said it yet, and what is told would go and come back.
  let isTold = false;
  let told: string | null = null;
  const twin = $derived.by(() => {
    if (isTold) return told;
    isTold = swarms.every(
      ({ name, word }) =>
        word || boards.some(({ swarm, feeds }) => swarm === name && feeds !== null),
    );
    const one = { board, source: { type: 'subscription', name: reading.name } } as const;
    told = !isFollowing && isTwice(one, followedIn(boards, one)) ? board.swarm : null;
    return told;
  });

  const now = getNow();
  const texts = $derived(new Texts(board));
  const { fresh: above, earlier: below } = $derived(reading);
  const looked = $derived(reading.before?.looked ?? null);
  const since = $derived(typeof looked === 'number' ? { at: looked } : looked);
  let isFreshBelow = $state(false);
  let isOfflineBelow = $state(false);

  /** The whole feed in the other order: without the line, for it says nothing of what is new. */
  const best = $derived.by(() => {
    const { isChosen, isRefused, items } = reading.best;
    return isChosen && !isRefused ? (items?.flatMap((item) => board.row(item) ?? []) ?? []) : null;
  });

  let stood: readonly RowOf[] | null = null;
  let wasOpen = $state(false);
  /** Below the open sentence. Until there is an answer, what stood there stays. The rows always read it, so
   * what it writes beside is never behind. */
  const tried = $derived.by(() => {
    if (!sentence || isLiving) return (stood = null);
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
    return !isLiving && !wants.everything && broughtBy(wants, row) === null;
  }

  /** The three that need most of all that can stand in the place of the sentence, with her longest name. It
   * has room for each, so none of her feeds moves for it. */
  function longestOf(moment: Moment, feeds: readonly [string, Follows][]): Moment[] {
    const name = feeds.reduce((long, [name]) => (name.length > long.length ? name : long), '');
    const atRest = { ...moment, hand: null, running: null, last: null, full: moment.places };
    return [
      atRest,
      { ...atRest, hand: { type: 'ends', name } },
      {
        ...atRest,
        last: { pressed: { type: 'ends', name }, outcome: { type: 'ended', brings: NOTHING } },
      },
    ];
  }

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
  const isNearThumb = $derived(hasNews && isPhone && !isFollowing && reading.hasOrders);

  const isThere = $derived(above !== null);
  let asTheyCame: Follows | null = null;
  /** Of many things the large sentence says those first that were heard last. Once, when the list is made,
   * and never under her eyes. Null: it is not known yet which. Without a line that may take hours, so it
   * leaves them as they came, and stays with that. */
  const said = $derived.by(() => {
    const made = reading.follows;
    void choice.round;
    // Nobody has said yet what it holds.
    if (board.feeds === null && isNothing(made)) return null;
    if (!isFollowing || !isMany(made)) return made;
    if (!isThere && board.offlineSince !== null) asTheyCame = made;
    if (asTheyCame === made) return made;
    if (!isThere) return null;
    return untrack(() => {
      const { rows } = board.list(FOLLOWING, '');
      const heard = Array.isArray(rows) ? rows : [];
      return { ...made, ...byLastHeard(made, heard, board.topics?.topics ?? []) };
    });
  });

  // Of the sentence that is open, or else of the list.
  const follows = $derived(sentence?.shaping.wants ?? said ?? reading.follows);

  // Behind a post, on the phone: what comes in above it leaves the row she comes back to at its height.
  $effect.pre(() => {
    void [best, above, below];
    if (!isPhone || view.item === null) return;
    const openRow = () => document.querySelector('.rows [data-item][aria-current]');
    const before = openRow()?.getBoundingClientRect().top;
    if (before === undefined) return;
    void tick().then(() => {
      const row = openRow();
      const box = row?.closest('.rows');
      if (row && box) box.scrollTop += row.getBoundingClientRect().top - before;
    });
  });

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
{/snippet}
<!-- What has no room in the head. The line it goes to is as high without it. -->
{#snippet lower()}
  {#if isFreshBelow}{@render fresh()}{/if}
  {#if isOfflineBelow && board.offlineSince !== null}
    <div class="fresh">{@render offline()}</div>
  {/if}
{/snippet}
{#snippet loading()}
  {#if above === null && isOfflineBelow}<div class="loading">{@render offline()}</div>{/if}
{/snippet}
{#snippet besideWay()}
  {#if !isFreshBelow}{@render fresh()}{/if}
  {#if !isOfflineBelow}{@render offline()}{/if}
{/snippet}

{#snippet head()}
  <PlaceHead
    name={nameOf(view)}
    follows={said ?? reading.follows}
    isLarge={isFollowing}
    {among}
    {twin}
    {width}
    isLate={said === null}
    instead={isCrowded && sentence ? why : undefined}
    back={way}
    {newPost}
    {fresh}
    {offline}
    bind:isFreshBelow
    bind:isOfflineBelow
    {stands}
    takesFocus={wasOpen}
    onopen={(at) => {
      wasOpen = true;
      onopen(at, said ?? reading.follows);
    }}
    {onbringback}
  />
{/snippet}

{#snippet whose()}
  {#if among}
    {#if isPhone}<BackLine {...way} />{/if}
    <div class="whose"><Whose {...among} {width} /></div>
  {/if}
{/snippet}

{#snippet why()}
  {#if sentence}
    {const moment = $derived({ ...sentence.shaping.momentAt(now()), choosing: null })}
    {const { full, places } = $derived(moment)}
    <div class="whys">
      <!-- To follow something she needs only one of all places, and nineteen are not too many. -->
      {@render line({ ...moment, full: full === places ? full : null })}
      {#each longestOf(moment, sentence.shaping.others) as most, at (at)}
        <div class="unseen">{@render line(most)}</div>
      {/each}
    </div>
  {/if}
{/snippet}
{#snippet line(moment: Moment)}
  <SmallLine small={smallLineOf(moment, now())} before="" onback={() => {}} />
{/snippet}

{#if sentence}
  <OpenSentenceShown
    bind:this={opened}
    shaping={sentence.shaping}
    offered={sentence.offered}
    name={nameOf(view)}
    back={out}
    beside={isLiving ? besideWay : offline}
    title={isAlone && among ? whose : undefined}
    instead={isCrowded ? head : undefined}
    living={isLiving && above ? rows : null}
    end={best ? reading.best.next : reading.end}
    more={() => void (best ? reading.best.more() : reading.more())}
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
    note={loading}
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
      {@render lower()}
      {#if isNearThumb}{@render news()}{/if}
    </Orders>
  {:else if isFreshBelow || isOfflineBelow}
    <Orders chosen={null}>{@render lower()}</Orders>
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

  .whys {
    display: grid;

    > :global(*) {
      grid-area: 1 / 1;
    }
  }

  /* Over the blanks, where the line of the rows will be. */
  .loading {
    position: relative;

    > :global(span) {
      position: absolute;
      top: 0;
      right: 18px;
      z-index: 1;
    }
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) .loading > :global(span) {
    right: 14px;
  }

  /* As high as beside New post. */
  .whose {
    position: relative;
    display: flex;
    margin: -1px -2px 12px 0;
  }

  :global([data-width='phone']) .whose {
    margin: 0 0 12px;
  }

  /* As far from the line as the last new row. */
  .below {
    padding-top: 18px;
  }
</style>
