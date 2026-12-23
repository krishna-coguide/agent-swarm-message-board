<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import Find from '../frame/Find.svelte';
  import type { Room } from '../frame/Frame.svelte';
  import Herself from '../frame/Herself.svelte';
  import { voicesOf } from '../frame/voices';
  import { ageOf } from '../parts/age';
  import { getNow } from '../parts/clock.svelte';
  import Icon from '../parts/Icon.svelte';
  import { isTyping } from '../parts/keys';
  import NewPostLink from '../parts/NewPostLink.svelte';
  import type { Swarm } from '../frame/swarm';
  import Elsewhere from '../parts/Elsewhere.svelte';
  import { isCut, onlyOut } from '../parts/Offline.svelte';
  import { isCovered } from '../parts/over';
  import { addressOf, newPostIn, pageAt, topicsOf } from '../router';
  import OfflineFoot from '../window/OfflineFoot.svelte';
  import { whole } from '../window/whole';
  import Beside from './Beside.svelte';
  import { Going } from './going.svelte';
  import type { Said, Topics } from './made.svelte';
  import Others from './Others.svelte';
  import Piece from './Piece.svelte';
  import { birdSize, silenceOf } from './places';
  import Register from './Register.svelte';
  import Speaking from './Speaking.svelte';
  import Swarms from './Swarms.svelte';
  import Title from './Title.svelte';

  type Props = {
    board: Board;
    /** Of all her swarms. */
    among: readonly Board[];
    room: Room;
    topics: Topics;
    /** Every swarm she is in, this one among them. */
    swarms: readonly Swarm[];
  };
  let { board, among, room, topics, swarms }: Props = $props();

  /** From the top of the list to the end of its first row, in pixels. */
  const FIRST_NAMES = 30;

  const now = getNow();
  const isPhone = $derived(room.width === 'phone');
  const { page, typing } = $derived(topics);
  const isQuiet = $derived(
    page?.type === 'quiet' || (page?.type === 'few' && page.talking.length === 0),
  );
  const total = $derived(page?.answer.total);
  const isTyped = $derived(typing.words.trim() !== '');
  /** Whose topics these are has to be said then. */
  const isSeveral = $derived(swarms.length > 1);
  /** All her other swarms stand in the head, and behind the field once she asks for them there: it leaves them
   * less room. Folded again when the page is made anew. */
  let unfolded = $derived.by(() => {
    void page;
    return { isAtRest: false, isAtField: false };
  });
  const isUnfolded = $derived(unfolded.isAtRest);
  /** With words in the field at the head there is no room for them. */
  const hasOthers = $derived(isSeveral && !isPhone && !(room.search.isAtHead && isTyped));
  /** Their lines stay free while she searches, and the page does not move. */
  const heldHeight = $derived.by(() => {
    void [isTyped, unfolded];
    return isUnfolded && room.search.isAtHead ? untrack(() => headHeight) : null;
  });
  /** The pill with the gap before it, and her bird with that before it. */
  const FRESH_PX = 104;
  const birdWidth = $derived(isQuiet ? 0 : 52);
  let headWidth = $state(0);
  let nameWidth = $state(0);
  let nameHeight = $state(0);
  let nameEnd = $state(0);
  /** On its last line, behind all that stands there. */
  const atNameEnd: Attachment<HTMLElement> = (end) => {
    void [nameWidth, nameHeight, total, isTyped, typing.hits.length];
    nameEnd = end.offsetLeft;
  };
  /** It comes by itself, so it may push nothing down. Without room it lies over the page, and beside a
   * second line it stands apart from the name, which would break elsewhere for it. */
  const freshAt = $derived.by(() => {
    if (!isPhone || !isSeveral) return null;
    if (headWidth - 36 - nameEnd - birdWidth < FRESH_PX) return 'over';
    return nameHeight > 30 ? 'second' : null;
  });
  const going = untrack(
    () =>
      new Going(
        typing,
        () => room.search.isAtHead,
        () => !room.search.isAtHead && !isPhone,
        () => isCut(board),
      ),
  );

  let box = $state<HTMLElement>();
  let height = $state(0);
  let headHeight = $state(0);
  /** Of the page below the head, as long as that has one line. More lines in it take no topic away. */
  const seen = $derived(height + headHeight - 60);
  // As many as leave the first names of the list in sight. Begins anew with each change of what must
  // fit, as a new object even if it was at 4 already.
  let most = $derived.by(() => {
    void [seen, page];
    return { count: 4 };
  });
  $effect(() => {
    // Asked first, because the list comes with the page.
    if (isPhone || !page?.news.length || most.count === 1) return;
    const list = box?.querySelector<HTMLElement>('.register');
    if (list && list.offsetTop + FIRST_NAMES > seen) most = { count: most.count - 1 };
  });
  /** The phone has room for fewer. */
  const last = $derived.by((): Said[] => {
    if (!page) return [];
    const { type, news, talking, last, followsNothing } = page;
    if (type !== 'quiet') return last;
    if (news.length) return last.slice(0, isPhone ? Math.max(0, 1 - talking.length) : most.count);
    const fresh = followsNothing ? last.filter(({ isFresh }) => isFresh) : [];
    if (!fresh.length) return last.slice(0, isPhone ? 5 : 6);
    const read = last.filter(({ isFresh }) => !isFresh).slice(0, 2);
    return [...fresh.slice(0, isPhone ? 4 : 6), ...read];
  });
  /** Nothing is new for her, so nothing stands there in white. */
  const isCalm = $derived.by(() => {
    if (!page || page.news.length) return false;
    const isAboutHers = page.type === 'quiet' && !page.followsNothing;
    return isAboutHers || !last.some(({ isFresh }) => isFresh);
  });
  const sentence = $derived.by(() => {
    const count = topics.newIn((page?.news ?? []).flatMap(({ rows }) => rows));
    if (count) return `${topics.isMany() ? '50+' : count} new for you`;
    return isCalm || page?.news.length
      ? 'Nothing new since you were here'
      : 'New since you were here';
  });
  /** By the latest answer, and not by the page, which stays as it was made. */
  const silence = $derived(silenceOf(board.topics?.topics ?? [], now()));
  /** Its line keeps its place once somebody speaks, or the one above would move. */
  const wasSilent = $derived(silenceOf(page?.answer.topics ?? [], now()) !== null);

  const axis = $derived.by(() => {
    if (isQuiet) return isPhone ? 64 : 76;
    const birds = (page?.talking ?? []).map(({ topic }) => birdSize(voicesOf(topic), isPhone));
    return Math.max(isPhone ? 36 : 40, ...birds);
  });
  const REST_MS = 500;
  /** For a screen reader, once typing rests. */
  let found = $state('');
  /** Where the field has no list that says it. */
  const opens = $derived.by(() => {
    const goal = isPhone || room.search.isAtHead ? room.search.jump?.lit : null;
    if (!goal) return null;
    if (!('name' in goal)) return { name: 'Search posts', says: 'Enter searches the posts' };
    const isElsewhere = goal.swarm !== board.swarm && goal.kind !== 'swarm';
    const name = isElsewhere ? `${goal.name} in ${goal.swarm}` : goal.name;
    const isMember = goal.kind === 'member';
    return { name, says: `Enter opens ${name}${isMember ? ', a member' : ''}` };
  });
  /** All that has been said, or an answer that changes nothing would say it again. */
  let said = { words: '', topics: '', name: '' };
  $effect(() => {
    const { length } = typing.hits;
    const { words } = typing;
    const topics = `${length || 'No'} ${length === 1 ? 'topic' : 'topics'}`;
    const now = { words, topics, name: opens?.name ?? '' };
    if (!isTyped || typing.isUnsure) {
      found = '';
      said = { words: '', topics: '', name: '' };
      return;
    }
    const isSaid = said.words === words && said.topics === topics;
    if (isSaid && (said.name || !now.name)) {
      // An arrow has moved the light.
      if (now.name && said.name !== now.name) found = now.name;
      said = { ...now, name: now.name || said.name };
      return;
    }
    const timer = setTimeout(() => {
      found = opens ? `${topics}. ${opens.says}.` : topics;
      said = now;
    }, REST_MS);
    return () => clearTimeout(timer);
  });
  /** Said of the topics on this page. */
  const count = $derived(
    isTyped && !typing.isUnsure ? `${typing.hits.length} of ${total}` : String(total ?? 99),
  );
  const hrefOf = (name: string) =>
    addressOf(board.swarm, { source: { type: 'topic', name }, words: '', item: null });
  const ageAt = ({ topic }: Said) => ageOf(topic.last, now());

  // Seen once a day: birds and titles light up from the top down.
  let isArriving = $state(untrack(() => topics.arrive()));
  const arrived = () => (isArriving = false);
  const atItsPlace: Attachment<HTMLElement> = (box) => {
    // Made anew it begins at the top.
    void topics.page;
    box.scrollTop = untrack(() => topics.left.place);
    const keep = () => (topics.left.place = box.scrollTop);
    box.addEventListener('scroll', keep, { passive: true });
    return () => box.removeEventListener('scroll', keep);
  };

  async function again(): Promise<void> {
    arrived();
    await topics.again(room.moving);
  }

  function press(event: KeyboardEvent): void {
    if (room.isBehind || room.isUnfolded || event.defaultPrevented || isTyping(event)) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.key !== 'n') return;
    event.preventDefault();
    void again();
  }

  // The link "All topics" makes the page anew, also from the page itself, and Back does not: only
  // the history knows which it was.
  onMount(() => {
    const open = (isHere: boolean) => {
      const at = pageAt(new URL(location.href));
      if (at.type !== 'topics' || at.swarm !== board.swarm) return;
      // Loaded anew, or come back to, an entry can say so although nothing lies there any more.
      if (isCovered() && topics.page) return;
      topics.open(window.navigation?.currentEntry?.id, room.moving, isHere);
    };
    open(false);
    const pressed = () => open(true);
    window.navigation?.addEventListener('currententrychange', pressed);
    return () => window.navigation?.removeEventListener('currententrychange', pressed);
  });

  $effect(() => {
    const { toMake } = topics;
    if (!toMake) return;
    const leaving = new AbortController();
    untrack(() => void topics.make(toMake, leaving.signal));
    return () => leaving.abort();
  });
</script>

<svelte:window
  onkeydown={press}
  onkeydowncapture={arrived}
  onpointerdown={arrived}
  onwheel={arrived}
/>

{#snippet lastly(said: Said, index: number, look: 'last' | 'few', isPale: boolean)}
  <Piece
    name={said.topic.name}
    href={hrefOf(said.topic.name)}
    {typing}
    {look}
    {isPale}
    at={(page?.news.length ?? 0) + (page?.talking.length ?? 0) + index}
  >
    {#snippet left()}
      <!-- Each age only once. -->
      {#if look === 'few' || !index || ageAt(last[index - 1] ?? said) !== ageAt(said)}
        {ageAt(said)}
      {/if}
    {/snippet}
    {#if said.row}
      <Title {board} row={said.row} topic={said.topic.name} isPale={isCalm} />
    {:else}
      <div class="room"></div>
    {/if}
  </Piece>
{/snippet}

{#snippet away()}
  {#if typing.away && !isPhone}
    <!-- The field keeps the focus. -->
    <button
      class="away"
      onpointerdown={(event) => event.preventDefault()}
      onclick={typing.away.show}
    >
      {typing.away.says} <i>{typing.away.arrow}</i>
    </button>
  {/if}
{/snippet}

{#snippet instead()}
  <div style:margin-left="{count.length - String(total ?? 99).length}ch">{@render away()}</div>
{/snippet}

{#snippet news()}
  {#if topics.spoken && board.offlineSince === null && !room.search.isAtHead}
    <button class={['fresh', freshAt]} style:--bird="{birdWidth}px" onclick={again}>
      <Icon name="send" size={14} />{topics.spoken} spoke
    </button>
  {/if}
{/snippet}

{#snippet blank()}
  <div class="blank">
    <i></i>
    <div><i></i><i></i></div>
  </div>
{/snippet}

<section
  class={{ all: true, typed: isTyped, arriving: isArriving }}
  style:--axis="{axis}px"
  aria-labelledby="topics-name"
>
  <header
    class={{ seek: room.search.isAtHead, several: isSeveral, tall: isUnfolded && !isPhone }}
    style:min-height={heldHeight && `${heldHeight}px`}
    bind:offsetHeight={headHeight}
    bind:clientWidth={headWidth}
  >
    <div class="name" bind:offsetWidth={nameWidth} bind:offsetHeight={nameHeight}>
      <h1 id="topics-name" class={{ spoken: room.search.isAtHead }} tabindex="-1">
        Topics{isSeveral ? ` in ${board.swarm}` : ''}
      </h1>
      {#if (page || hasOthers) && !room.search.isAtHead}
        <!-- Its place is there before it is known, and gets no wider while she types, or what stands
             behind it would move. -->
        <span
          class="total"
          style:width={hasOthers ? `${String(total ?? 99).length}ch` : null}
          style:visibility={page ? null : 'hidden'}
        >
          {count}
        </span>
      {/if}
      {#if isSeveral && isPhone}
        {#if !isTyped}<Swarms
            {swarms}
            at={board.swarm}
            label="Topics of your swarms"
            leadTo={topicsOf}
          />{/if}
        <span {@attach atNameEnd}></span>
      {/if}
    </div>
    {#if room.search.isAtHead}
      <Find
        words={typing.words}
        hear={room.search.hear}
        press={(event) => typing.press(event)}
        isAsked={room.search.isAsked}
        onfocus={room.search.onfocus}
        onblur={() => typing.words || room.search.leave()}
        jump={room.search.jump}
        hasRows={false}
      />
    {/if}
    <p role="status">{found}</p>
    <!-- Her other swarms take the room of what `whole` hides. This one is as wide as before then, and the
         observers have nothing to look at twice. -->
    <div
      class={{ behind: true, line: room.search.isAtHead }}
      {@attach hasOthers && room.search.isAtHead && whole}
    >
      {#if room.search.isAtHead && room.search.jump}
        <Beside
          {typing}
          jump={room.search.jump}
          total={total ?? 0}
          within={isSeveral ? board.swarm : null}
        />
      {/if}
      {#if hasOthers}
        <Others
          others={swarms.filter(({ name }) => name !== board.swarm)}
          made={page}
          isAway={isTyped}
          isUnfolded={room.search.isAtHead ? unfolded.isAtField : isUnfolded}
          onunfold={() => (unfolded = { isAtRest: true, isAtField: room.search.isAtHead })}
          isOffline={board.offlineSince !== null && !onlyOut(board, among)}
          news={room.search.isAtHead ? undefined : news}
          {instead}
        />
      {:else}
        {#if !room.search.isAtHead}{@render away()}{/if}
        {@render news()}
      {/if}
    </div>
    <NewPostLink href={newPostIn(board.swarm, null)} isPale={!page} isSign={room.search.isAtHead} />
    {#if !isQuiet}<Herself />{/if}
  </header>
  <div
    class={{ box: true, cut: isCut(board) }}
    bind:this={box}
    bind:clientHeight={height}
    {@attach atItsPlace}
    {@attach going.follow}
  >
    {#if board.waitsForTab}
      <div class="elsewhere"><Elsewhere /></div>
    {:else if !page}
      <div role="status" aria-label="Loading">
        {#each { length: 6 }, index (index)}{@render blank()}{/each}
      </div>
    {:else}
      {#if isQuiet}
        <div class={{ her: true, few: page.type === 'few' }}>
          {#if isPhone}<Herself size={axis} />{:else}<Bird
              name={board.me}
              size={axis}
              isMuted
            />{/if}
          <div>
            <h2>{sentence}</h2>
            {#if !page.talking.length && (silence || wasSilent)}
              {const isKnown = $derived(silence !== null && board.offlineSince === null)}
              <div class="silence" style:visibility={isKnown ? null : 'hidden'}>
                Nobody has spoken {silence}
              </div>
            {/if}
          </div>
        </div>
      {/if}
      {#each page.news as { topic, rows, shown }, index (topic)}
        {const count = $derived(topics.newIn(rows))}
        {const more = $derived(count - topics.newIn(shown))}
        {const isMany = $derived(topics.isMany(topic))}
        <Piece name={topic} href={hrefOf(topic)} {typing} look="news" at={index}>
          {#snippet left()}{#if count}{isMany ? '50+' : count} new{/if}{/snippet}
          {#each shown as row (row.listed.item)}
            <Title {board} {row} {topic} hasHome />
          {/each}
          {#if more}
            <div class="rest">{isMany ? `More in ${topic}` : `${more} more`}</div>
          {/if}
        </Piece>
      {/each}
      {#each page.talking as said, index (said.topic.name)}
        <Speaking
          {board}
          {said}
          {typing}
          {isPhone}
          isFirst={index === 0}
          at={page.news.length + index}
        />
      {/each}
      {#each last as said, index (said.topic.name)}
        {@render lastly(
          said,
          index,
          page.type === 'few' ? 'few' : 'last',
          page.news.length > 0 || isCalm || !said.isFresh,
        )}
      {/each}
      {#if page.type !== 'few'}
        <Register
          {board}
          topics={page.answer.topics}
          total={page.answer.total}
          talking={page.talking.map(({ topic }) => topic)}
          {typing}
          {isPhone}
        />
      {/if}
    {/if}
  </div>
  <OfflineFoot {board} {among} />
</section>

<style>
  .all {
    --silent: light-dark(#c2c2c9, #4a4a51);
    --silent-haze: light-dark(rgb(226.8 226.8 226.8), rgb(27.8 27.8 27.8));
    --silent-clear: 10.5%;

    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--sheet);
    --foot-ground: var(--sheet);
    --foot-side: transparent;
  }

  @media (prefers-color-scheme: light) {
    .all {
      --silent-clear: 28.08%;
    }
  }

  :global(:root[data-look='light']) .all {
    --silent-clear: 28.08%;
  }

  :global(:root[data-look='dark']) .all {
    --silent-clear: 10.5%;
  }

  header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    height: 60px;
    padding: 0 18px 0 24px;
  }

  .seek {
    padding: 0 14px 0 8px;

    :global(search) {
      width: 300px;
      margin: 0;
    }

    :global(search button) {
      right: 5px;
    }
  }

  .name {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  /* What is only heard takes no gap. */
  .seek > .name {
    display: contents;
  }

  /* The number stands behind the last line of a name that takes two. */
  .several:not(.seek) > .name {
    display: block;
    flex: 0 1 auto;
    min-width: 0;
    line-height: 22px;
    text-wrap: balance;

    > h1:not(.spoken) {
      display: inline;
      overflow-wrap: anywhere;
    }

    > .total {
      display: inline-block;
      margin: 0 0 0 8px;
    }
  }

  .behind {
    display: contents;
  }

  .line {
    display: flex;
    flex: 1;
    align-items: inherit;
    gap: 8px;
    min-width: 0;
  }

  .tall {
    align-items: flex-start;
    height: auto;
    min-height: 60px;
    padding-block: 13px;

    > .name {
      margin-block: 6px;
    }
  }

  h1 {
    outline: 0;
    color: var(--text-1);
    font-size: 18px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  .total {
    margin-right: 6px;
    color: var(--text-3);
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    white-space: nowrap;
  }

  .away {
    height: 30px;
    padding: 0 9px;
    border-radius: 8px;
    color: var(--text-2);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    white-space: nowrap;

    &:hover {
      background: var(--hover);
      color: var(--text-1);
    }

    i {
      margin-left: 4px;
      color: var(--text-3);
      font-style: normal;
    }
  }

  p {
    position: absolute;
    overflow: hidden;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
  }

  .fresh {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 10px 0 7px;
    border-radius: 13px;
    background: var(--on);
    color: var(--text-1);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;

    &:hover {
      background: var(--edge-strong);
    }

    &:active {
      background: var(--press);
    }
  }

  .box {
    position: relative;
    flex: 1;
    overflow: hidden auto;
    /* The ground under the mouse lies behind the words and before the sheet. */
    isolation: isolate;
    padding: 16px 24px 60px;
    scrollbar-width: none;

    > :global(*) {
      max-width: 920px;
      margin-inline: auto;
    }

    > :global(.register) {
      margin-top: 38px;
    }
  }

  /* What lies behind the line at the foot is not in sight. */
  .cut {
    scroll-padding-bottom: 44px;
  }

  .her {
    display: flex;
    align-items: center;
    gap: 20px;
    margin-bottom: 26px;
    color: var(--text-3);
    font-size: 13.5px;
    line-height: 19px;

    h2 {
      margin-bottom: 3px;
      color: var(--text-1);
      font-size: 21px;
      font-weight: 650;
      letter-spacing: -0.018em;
      line-height: 27px;
    }
  }

  .room {
    height: var(--title-line, 22px);
  }

  .silence {
    padding-bottom: 2px;
  }

  .rest {
    color: var(--text-2);
    font-size: 15px;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    line-height: 25px;
  }

  .elsewhere {
    color: var(--text-3);
  }

  .blank {
    display: grid;
    grid-template-columns: var(--axis) 1fr;
    gap: 0 20px;
    margin-bottom: 26px;

    i {
      display: block;
      width: 40%;
      height: 9px;
      border-radius: 5px;
      background: var(--hover);
    }

    > i {
      justify-self: end;
      width: 36px;
      height: 36px;
      border-radius: 9px;
    }

    div > i:first-child {
      width: 92px;
      height: 11px;
      margin: 4px 0 11px;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .arriving :global(article :is(svg, p, .beginning, .others)) {
      animation: light 0.28s calc(0.11s + 0.09s * var(--at)) ease-out backwards;
    }
  }

  @media (prefers-reduced-motion: no-preference) and (max-width: 760px) {
    .arriving :global(article :is(svg, p, .beginning, .others)) {
      animation-duration: 0.4s;
      animation-delay: calc(0.08s * var(--at));
    }
  }

  @keyframes light {
    from {
      opacity: 0.14;
    }
  }

  .typed .her {
    --text-1: var(--silent);
    --text-3: var(--silent);
  }

  .typed .her :global(svg) {
    --full: 0%;
    --clear: var(--silent-clear);
    --haze: var(--silent-haze);
  }

  :global([data-width='phone']) {
    .all {
      background: none;
      --foot-ground: var(--list);
    }

    header {
      height: 58px;
      padding: 6px 18px 0;
    }

    /* Only a name that takes two lines makes it higher. */
    .several {
      position: relative;
      z-index: 1;
      height: auto;
      min-height: 58px;

      > .name {
        max-width: calc(100% - 52px);
      }
    }

    .second {
      position: absolute;
      right: calc(18px + var(--bird));
      bottom: 2px;
    }

    .over {
      position: absolute;
      top: 100%;
      right: 18px;
      background: var(--field);
      box-shadow: 0 0 0 1px var(--edge-strong);
    }

    .silence {
      padding: 0;
      line-height: 18px;
    }

    .total {
      font-size: 15px;
    }

    .box {
      padding: 0 18px 44px;

      > :global(.register) {
        margin-top: 26px;
      }
    }

    .her {
      gap: 14px;
      padding-top: 2px;
      margin-bottom: 24px;

      h2 {
        letter-spacing: -0.02em;
        line-height: 26px;
        text-wrap: balance;
      }
    }

    .few h2 {
      font-size: 24px;
    }

    .rest {
      margin-top: 7px;
      font-size: 14px;
      line-height: 20px;
    }

    .blank {
      gap: 0 14px;
      margin-bottom: 34px;
    }
  }
</style>
