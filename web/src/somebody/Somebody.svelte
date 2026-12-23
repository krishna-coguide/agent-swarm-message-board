<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { Silence } from '../board/board';

  /** Among several swarms his wall comes whole, once. Until then only he stands there, and why the rest
   * does not. */
  export type Awaited = { silence: Silence | null };
</script>

<script lang="ts">
  import { getAbortSignal, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import type { Board } from '../board/board';
  import type { Room } from '../frame/Frame.svelte';
  import { getAddressOf, isCommon } from '../parts/common';
  import Icon from '../parts/Icon.svelte';
  import { isTyping } from '../parts/keys';
  import { turnPage } from '../parts/turn';
  import { goTo, newPostAmong, newPostIn } from '../router';
  import { type Choice, keyOf, rowsOf } from '../window/choice.svelte';
  import OfflineFoot from '../window/OfflineFoot.svelte';
  import { type Around, NOBODY, speakingWith } from './company';
  import Portrait from './Portrait.svelte';
  import { Heard } from './heard.svelte';
  import Said from './Said.svelte';
  import Way from './Way.svelte';
  import { wayBack } from './way';
  import { wayToHers } from './wayToHers';

  type Props = {
    board: Board;
    /** Of all her swarms. */
    among: readonly Board[];
    choice: Choice;
    /** Another name is another page: made anew with `{#key}`. */
    name: string;
    room: Room;
    /** Why nobody hears of his swarm, where several are read together. */
    silence?: Silence | null;
  };
  let { board, among, choice, name, room, silence = null }: Props = $props();

  const source = $derived({ type: 'author', name } as const);
  const list = $derived(board.list(source, ''));
  const isPlaced = isCommon();
  const addressOf = getAddressOf();
  const isPhone = $derived(room.width === 'phone');
  /** The side goes on without a swarm that is late. */
  const topicsHere = $derived(room.moving.answerOf(board) ?? board.topics);
  const isLoaded = $derived.by(() => {
    if (!list.rows) return false;
    if (!isPlaced) return true;
    // On the phone they stand below the wall, and would jump when it comes.
    return board.following !== null && (!isPhone || topicsHere !== null);
  });
  const isKnown = $derived(isLoaded && topicsHere !== null);
  const awaited = $derived(isPlaced && !isKnown ? { silence } : null);
  const rows = $derived(isLoaded ? rowsOf(list) : []);
  const heard = $derived(new Heard(board, getAbortSignal()));
  const isSilent = $derived(isLoaded && !awaited && rows.length === 0);
  /** Beside an open post the same list stands in another form, with a place of its own. */
  const place = $derived(`page of ${name}`);

  const way = untrack(() => {
    // Nothing behind her bird leads to a page among all swarms. And above her own name it would read as if
    // she were there already.
    const hers = isPlaced || name === board.me ? null : wayToHers(board.me);
    return hers ?? wayBack(isPlaced ? null : board.swarm, { swarm: board.swarm, name });
  });

  let round = $state(0);
  // Taken when both are there and when new ones are let in. Until then nobody comes or goes.
  const around = $derived.by(() => {
    // After more than 200 new ones the list comes a moment later.
    void [round, list.talksWith];
    return isKnown ? untrack(gather) : null;
  });

  /** Another one with each of these: the rows may be from an earlier visit until the first answer. */
  const opening = $derived([round, list.talksWith]);

  function gather(): Around {
    return {
      talksWith: list.talksWith ?? NOBODY,
      speaking: speakingWith(name, rows, topicsHere?.topics ?? []),
      rating: rows[0]?.listed.rating ?? null,
    };
  }

  // On the phone nothing stands open beside it. Who has not come back finds its beginning there: a
  // step back always leaves one ahead.
  const isNew = untrack(() => isPhone && 'navigation' in window && !navigation.canGoForward);
  if (isNew) untrack(() => (choice.places[place] = 0));

  /** The sentence whose two sides are shown. Whoever comes back finds the one she had opened. */
  let held = $state(isNew ? null : untrack(() => choice.lastOpen));
  let isNameSeen = $state(true);
  let page = $state<HTMLElement>();
  let words = $state<HTMLElement>();
  /** On the phone all of the page scrolls, else the sentences alone. */
  const box = $derived(isPhone ? page : words);

  const itemAt = (target: EventTarget | null) =>
    target instanceof Element
      ? Number(target.closest<HTMLElement>('[data-item]')?.dataset.item) || null
      : null;
  const sentences = () => [...(words?.querySelectorAll<HTMLElement>('[data-item]') ?? [])];

  /** The pointer lets go only of what the keyboard does not hold. */
  function letGo(): void {
    held = itemAt(words?.querySelector(':focus-visible') ?? null);
  }

  /** Runs once all of it stands there. Beside the post she can have gone on to another sentence. */
  const atItsPlace: Attachment = (element) => {
    // `box` is not bound yet.
    const scrolling = isPhone ? element.parentElement : element;
    if (!scrolling) return;
    scrolling.scrollTop = untrack(() => choice.places[place]) ?? 0;
    const lit = untrack(() => sentences().find((one) => itemAt(one) === held));
    lit?.scrollIntoView({ block: 'nearest' });
    // The keyboard goes on from there.
    lit?.querySelector<HTMLElement>('h2 a')?.focus({ preventScroll: true });
    let from = scrolling.scrollTop;
    const keep = () => {
      if (scrolling.scrollTop === from) return;
      from = scrolling.scrollTop;
      choice.places[place] = from;
      if (isPhone) held = null;
    };
    scrolling.addEventListener('scroll', keep, { passive: true });
    return () => scrolling.removeEventListener('scroll', keep);
  };

  const opened: Attachment = () => void untrack(() => list.opened());

  const goesOn: Attachment = (end) => {
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.at(-1)?.isIntersecting) list.more();
      },
      { root: box, rootMargin: '600px' },
    );
    watcher.observe(end);
    return () => watcher.disconnect();
  };

  function letIn(): void {
    const { waiting } = list;
    list.letIn();
    if (waiting === 0) return;
    round += 1;
    choice.places[place] = 0;
    box?.scrollTo(0, 0);
  }

  // As in the window.
  $effect.pre(() => {
    if (choice.pressed !== keyOf({ source, words: '', item: null })) return;
    untrack(letIn);
    choice.pressed = null;
  });

  function step(by: 1 | -1): void {
    const all = sentences();
    const from = all.findIndex((one) => itemAt(one) === held);
    const next = all[from < 0 ? 0 : from + by];
    next?.querySelector<HTMLElement>('h2 a')?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: 'nearest' });
  }

  /** First it lets go of a sentence, then it leads to where she came from. */
  function goBack(): void {
    if (rows.every(({ listed }) => listed.item !== held)) {
      way.go();
      return;
    }
    words?.querySelector<HTMLElement>(':focus')?.blur();
    held = null;
  }

  function press(event: KeyboardEvent): void {
    if (room.isBehind || event.defaultPrevented || isTyping(event)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const does = actionOf(event);
    if (!does) return;
    event.preventDefault();
    does();
  }

  function actionOf({ key, shiftKey, target }: KeyboardEvent): (() => void) | undefined {
    switch (key) {
      case 'j':
      case 'ArrowDown':
        return () => step(1);
      case 'k':
      case 'ArrowUp':
        return () => step(-1);
      case ' ':
        // A button does its own work with it.
        if (target instanceof Element && target.closest('button')) return;
        return () => box && turnPage(box, shiftKey ? -1 : 1);
      case 'n':
        return letIn;
      case 'c':
        return () => goTo(isPlaced ? newPostAmong(null) : newPostIn(board.swarm, null), 'push');
      case 'Escape':
        return goBack;
    }
  }
</script>

<svelte:window onkeydown={press} />

<!-- `?` says at the foot of the wall what nothing on this page has: New post. -->
<div class={{ page: true, whole: isSilent }} data-keys={isSilent ? 'c' : undefined}>
  <div class={{ somebody: true, silent: isSilent }} bind:this={page}>
    {#if isPhone}
      <Way
        {way}
        {name}
        swarm={isPlaced ? board.swarm : null}
        isBadly={rows[0]?.listed.rating?.badly ?? false}
        isNamed={!isNameSeen}
        onup={() => page?.scrollTo(0, 0)}
      />
    {/if}
    <div class="wall" data-keys={isSilent ? undefined : 'c'}>
      <Portrait
        {board}
        {name}
        {around}
        {awaited}
        {isPhone}
        onseen={(isSeen) => (isNameSeen = isSeen)}
      />
    </div>
    {#if !isSilent}
      <section
        class="words"
        aria-label="What {name} has said"
        data-key="Space"
        bind:this={words}
        onpointermove={({ target, pointerType }) => {
          // Not when the page alone has moved, under the keys.
          if (pointerType === 'mouse') held = itemAt(target) ?? held;
        }}
        onpointerleave={({ pointerType }) => {
          if (pointerType === 'mouse') letGo();
        }}
        onfocusin={({ target }) => (held = itemAt(target) ?? held)}
        onfocusout={letGo}
        {@attach isLoaded && opened}
        {@attach isLoaded && atItsPlace}
      >
        {#if list.waiting && board.offlineSince === null}
          <button type="button" class="fresh" data-key="n" onclick={letIn}>
            <Icon name="send" size={14} />{list.waiting === 'many' ? '200+' : list.waiting} new
          </button>
        {/if}
        {#each rows as row (row.listed.item)}
          <Said
            {board}
            {heard}
            {row}
            {rows}
            href={addressOf(board.swarm, { source, words: '', item: row.listed.item })}
            isHeld={held === row.listed.item}
            round={opening}
          />
        {/each}
        {#if list.hasMore}{#key rows.length}<div {@attach goesOn}></div>{/key}{/if}
      </section>
    {/if}
  </div>
  {#if !awaited}<OfflineFoot {board} {among} />{/if}
</div>

<style>
  .page {
    --wall: clamp(300px, 100% - 700px, 480px);
    /* Below the bird, who stands in the middle of the whole height. */
    --foot-width: var(--wall);

    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .whole {
    --foot-width: auto;
    --foot-side: transparent;
  }

  .somebody {
    container-type: inline-size;
    position: relative;
    flex: 1;
    min-height: 0;
    background: var(--sheet);
  }

  /* He stands in the middle. In a low window he goes up, and the faces above him out of sight. */
  .wall {
    position: absolute;
    inset: 0 auto 0 0;
    display: grid;
    grid-template: minmax(0, 1fr) auto minmax(var(--below, 0px), 1fr) / 100%;
    align-content: end;
    width: var(--wall);
    /* Not `hidden`: what is out of sight at its edge could be scrolled into it, and the bird with it. */
    overflow: clip;
    background: var(--list);
    box-shadow: inset -1px 0 var(--edge);

    /* Kept for why she can't follow, with its link: five lines at most, and three from a wall of 360 px on.
     * It is as wide where the page has 1060, for its width is 100% - 700px. */
    &:has(:global(.follow)) {
      --below: clamp(82px, (1060px - 100cqw) * 999, 106px);
    }
  }

  .silent {
    background: var(--list);

    .wall {
      box-shadow: none;
    }
  }

  .words {
    --side: calc((100% - var(--wall) - 480px) / 2);

    position: absolute;
    z-index: 0;
    inset: 0 0 0 var(--wall);
    overflow: auto;
    padding: 22px max(40px, var(--side)) 60px max(calc(var(--wall) * 0.23), var(--side));
    scrollbar-width: none;
  }

  /* The list ends softly. */
  .somebody:not(.silent)::after {
    position: absolute;
    right: 0;
    bottom: 0;
    left: var(--wall);
    height: 40px;
    background: linear-gradient(to top, var(--sheet), transparent);
    content: '';
    pointer-events: none;
  }

  /* It hangs above the first sentence, so that nothing moves when it comes. */
  .fresh {
    --tone: var(--on);

    position: sticky;
    z-index: 2;
    /* Counted from inside the padding. */
    top: -16px;
    display: flex;
    gap: 4px;
    align-items: center;
    height: 26px;
    margin: -16px auto -10px;
    padding: 0 10px 0 7px;
    border-radius: 13px;
    /* Solid, for the sentences go by under it. */
    background: linear-gradient(var(--tone) 0 0) var(--sheet);
    color: var(--text-1);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;

    &:hover {
      --tone: var(--edge-strong);
    }
  }

  :global([data-width='phone']) {
    .page {
      --foot-width: auto;

      &:not(.whole) {
        --foot-ground: var(--sheet);
      }
    }

    .somebody {
      overflow: hidden auto;
      scroll-padding-bottom: 44px;
      scrollbar-width: none;

      &::after {
        display: none;
      }
    }

    .wall {
      position: static;
      display: block;
      width: 100%;
      box-shadow: none;
    }

    .words {
      position: relative;
      inset: auto;
      overflow: visible;
      padding: 0 18px 44px;
    }

    .fresh {
      top: 56px;
      height: 34px;
      /* Half over the edge of the sheet, between Follow and the first sentence. */
      margin: -14px auto -20px;
      padding: 0 14px 0 10px;
      border-radius: 17px;

      /* A finger that comes a little too high means this, and not Follow right above it. */
      &::before {
        position: absolute;
        inset: -4px 0 0;
        content: '';
      }
    }
  }
</style>
