<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { cubicInOut, linear } from 'svelte/easing';
  import { prefersReducedMotion, Tween } from 'svelte/motion';
  import type { Board } from '../board/board';
  import type { Brought } from '../writing/sent';
  import { setPlace } from '../files/shown';
  import { followOver } from '../parts/over';
  import { addressOf } from '../router';
  import Birds from './Birds.svelte';
  import type { Morning } from './morning.svelte';
  import type { Seat } from './seat';
  import { laidIn } from './laid';
  import { isStacked, sideOf, type Thing } from './places';
  import { wordsOf } from './words';
  import { syllablesIn } from './syllables';
  import { isOneLine } from './letters';
  import Table from './Table.svelte';

  type Props = {
    board: Board;
    morning: Morning;
    isPhone: boolean;
    /** What the keyboard of a phone covers below the room. */
    covered?: number;
    /** For the very first one who comes from the door: the room grows out of her seat there. */
    from?: Seat | null;
    /** The door, which stands under the room until then, is not seen any more. */
    uncover?: () => void;
    /** Time for the window, with the post that ends the room open. */
    leave?: (post: number) => void;
    /** The last title stands on the table, and the window comes when it has been read. */
    onending?: () => void;
    /** Somebody has spoken, on these topics. The side seats him there. */
    onsit?: (name: string, topics: readonly string[]) => void;
    /** Leads to New post, with what is begun there. */
    onnewpost?: (brought?: Brought) => void;
  };
  let {
    board,
    morning,
    isPhone,
    covered = 0,
    from = null,
    uncover,
    leave,
    onending,
    onsit,
    onnewpost,
  }: Props = $props();

  // What the table takes of the room, for the birds: they must not move with every line of text.
  const TABLE = { empty: 172, said: 248, phone: 191 };
  // That has room for one line of what was said, and one of hers.
  // On the phone her first line is larger than an answer, and the table as high.
  const LINE_HEIGHT = $derived(isPhone && morning.on === null ? 72 : 56);
  const SAID_HEIGHT = $derived(isPhone ? 157 - LINE_HEIGHT : 148);

  let room = $state<HTMLElement>();
  let width = $state(0);
  let height = $state(0);
  /** Of what was said, on the table. */
  let above = $state(0);
  /** And of what she writes. */
  let below = $state(0);

  const taken = $derived.by(() => {
    if (isPhone) return TABLE.phone;
    return morning.speakers.length ? TABLE.said : TABLE.empty;
  });
  // A long text is measured once before it is cut, and nobody gets smaller than nothing.
  const more = $derived.by(() => {
    const own = morning.holdsFiles ? below - LINE_HEIGHT : 0;
    return Math.min((height - taken) / 3, Math.max(0, above - SAID_HEIGHT + own));
  });
  const space = $derived({ width, height, free: height - taken, isPhone, more, covered });
  const side = $derived(sideOf(space, morning.birds.length));
  const isGiving = $derived(
    isPhone || (morning.birds.length > 2 ? side === null : isStacked(space)),
  );
  /** From three on the table is as long as the room. */
  const isLong = $derived(!isPhone && morning.birds.length > 2);

  /** What stands in the line counts for the reader, also on its way, or her beak would say it again
   * when it is stored. */
  function syllablesOf(name: string): number {
    // Whoever only shows something says nothing.
    const own = morning.heard
      .filter(({ author }) => author === name)
      .map((item) => laidIn(item).sentence);
    if (name === board.me) own.push(morning.line);
    const { news } = morning;
    // Until its text is there it is only in the list.
    if (name === news?.author && !morning.heard.some(({ item }) => item === news.item))
      own.push(wordsOf(news));
    return own.reduce((sum, words) => sum + syllablesIn(words), 0);
  }

  // The hundred leave the hall and she sits there alone. Then her tile becomes the room, and after
  // that the table rises. This is the only clock: the styles below begin with it.
  const ALONE_MS = 1500;
  const GROW_MS = 1150;
  const ARRIVE_MS = 1400;
  const passed = untrack(
    () => new Tween(from && !prefersReducedMotion.current ? 0 : ARRIVE_MS, { easing: linear }),
  );
  const isArriving = $derived(passed.current < ARRIVE_MS);
  const origin = $derived.by(() => {
    if (!from || !isArriving || !room) return null;
    const { left, top } = room.getBoundingClientRect();
    const tile = { x: from.x - left, y: from.y - top, size: from.size };
    return { tile, at: cubicInOut(Math.min(1, passed.current / GROW_MS)) };
  });

  // Back leads from there to the table.
  setPlace((item, file) => {
    const post = addressOf(board.swarm, { source: { type: 'swarm' }, words: '', item });
    return `${post}&file=${file}`;
  });

  /** What everybody looks at, where it will lie, and what only she sees so far. */
  let thing = $state.raw<Thing | null>(null);
  let hers = $state.raw<Thing | null>(null);
  const placing =
    (set: (thing: Thing | null) => void): Attachment<HTMLElement> =>
    (box) => {
      const look = () => {
        const all = [...box.querySelectorAll<HTMLElement>('.print, .picture, .row')];
        const it = all.find(({ offsetWidth }) => offsetWidth > 0) ?? box;
        let [left, top] = [0, 0];
        for (let at: Element | null = it; at instanceof HTMLElement && at !== room;) {
          left += at.offsetLeft;
          top += at.offsetTop;
          at = at.offsetParent;
        }
        set({ left, right: left + it.offsetWidth, middle: top + it.offsetHeight / 2 });
      };
      const watch = new ResizeObserver(look);
      // It moves with the table, which grows, and with the sentence.
      for (const part of [box, box.closest('form'), box.closest('.table')]) {
        if (part) watch.observe(part);
      }
      return () => {
        watch.disconnect();
        set(null);
      };
    };
  const lie = placing((it) => (thing = it));
  const lieHers = placing((it) => (hers = it));

  function arrive(delay: number, duration: number): void {
    void passed.set(ARRIVE_MS, { delay, duration }).then(uncover);
  }

  onMount(() => {
    morning.isSeen = true;
    if (isArriving) arrive(ALONE_MS, ARRIVE_MS);
    else if (from) uncover?.();
    return () => (morning.isSeen = false);
  });

  /** Whoever types or clicks never waits. A key still held down from the door is no letter. */
  function hurry(event: KeyboardEvent | PointerEvent): void {
    if (isArriving && !('repeat' in event && event.repeat)) arrive(0, 0);
  }

  // Two minutes without a key, a pointer or a word, and they fall asleep.
  const PATIENCE_MS = 120_000;
  let isAsleep = $state(false);
  let timer = 0;

  function stir(): void {
    isAsleep = false;
    clearTimeout(timer);
    timer = window.setTimeout(() => (isAsleep = true), PATIENCE_MS);
  }

  $effect(() => {
    void [morning.birds.length, morning.said.length];
    stir();
    return () => clearTimeout(timer);
  });

  $effect(() => morning.letIn());
  // Who spoke before she came may have done so yesterday, and the side counts this hour.
  let counted = untrack(() => morning.heard.length);
  $effect(() => {
    const [post] = morning.said;
    for (const { author } of morning.heard.slice(counted)) {
      untrack(() => onsit?.(author, post?.topics ?? []));
    }
    counted = morning.heard.length;
  });

  // Every sentence stands long enough to be read, from when it is there, and then the next one comes.
  // The one she answers stays as long as something stands in her line.
  const APPEAR_MS = 450;
  const READ_LINE_MS = 3000;
  const latest = $derived(morning.news ?? morning.said.at(-1));
  // By its number: the board makes it anew with each answer, and its time goes on.
  const latestItem = $derived(latest?.item);
  let since = 0;
  $effect(() => {
    if (latestItem) since = performance.now() + APPEAR_MS;
  });
  function lasts(): number {
    const isShort = latest && isOneLine(wordsOf(latest), { width, isPhone });
    return isShort ? READ_LINE_MS : 2 * READ_LINE_MS;
  }
  $effect(() => {
    const isNext = morning.end ? morning.isEndWaiting : morning.waiting.length > 0;
    if (!isNext || morning.line || morning.isHeld || !latest) return;
    const timer = setTimeout(() => morning.hear(), since + lasts() - performance.now());
    return () => clearTimeout(timer);
  });

  // The title that ends the room is the last one, and the post that opens. Whoever begins to write
  // meanwhile keeps the room, and once the line is empty again it has its whole time.
  const ending = $derived(morning.isEndWaiting ? undefined : morning.end?.item);
  $effect(() => {
    if (ending === undefined) return;
    untrack(() => onending?.());
    const timer = setTimeout(() => leave?.(ending), APPEAR_MS + untrack(lasts));
    return () => clearTimeout(timer);
  });

  // A picture that is open large would go with its sentence.
  $effect(() =>
    followOver(() => (morning.isHeld = room?.querySelector('dialog[open]') instanceof Element)),
  );
  // It stands large before her, so it is no news in her inbox. Of a post with a text only the title
  // does, and once the room ends something else.
  $effect(() => {
    const now = morning.said.at(-1);
    const isWhole = now && (now.kind.type === 'comment' || now.body === '');
    if (morning.on !== null && !morning.end && isWhole) untrack(() => board.markRead(now));
  });
</script>

<svelte:window
  onkeydowncapture={(event) => {
    stir();
    hurry(event);
  }}
  onpointerdowncapture={(event) => {
    stir();
    hurry(event);
  }}
  onpointermove={stir}
/>

<section
  aria-label="First morning"
  class={{ arriving: isArriving, long: isLong }}
  bind:this={room}
  bind:clientWidth={width}
  bind:clientHeight={height}
>
  {#if width && height}
    {#if isArriving}<div class="dusk"></div>{/if}
    <!-- A press on them does not take her out of the line. -->
    <div class="birds" role="none" onmousedown={(event) => event.preventDefault()}>
      <!-- She looks at her words, also while they are on their way. -->
      <Birds
        names={morning.birds}
        {space}
        {thing}
        {hers}
        speakers={morning.speakers}
        writer={morning.line ? board.me : null}
        {syllablesOf}
        {isAsleep}
        {origin}
      />
      <div class={{ veil: true, asleep: isAsleep }}></div>
    </div>
    <Table
      {board}
      {morning}
      {width}
      {isPhone}
      {side}
      {isGiving}
      {lie}
      {lieHers}
      {onnewpost}
      bind:above
      bind:below
    />
  {/if}
</section>

<style>
  section {
    position: relative;
    container-type: inline-size;
    border-radius: 12px;
    background: var(--ground);
    /* The line alone: a shadow would give the table an edge at its foot. */
    box-shadow: 0 0 0 1px var(--edge);
  }

  /* Each has a wall of his own, and the table reaches to those of the room. */
  .long {
    --table-side: 0px;

    box-shadow: none;

    :global(.table)::before,
    :global(.table)::after {
      display: none;
    }
  }

  /* The hall of the door is seen through it, and its wall goes dark behind her. */
  .arriving {
    overflow: hidden;
    background: none;
    box-shadow: none;
  }

  .dusk {
    position: absolute;
    inset: 0;
    background: var(--ground);
    animation: appear 0.4s 1.5s backwards;
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }

  .birds {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: inherit;
  }

  :global([data-width='phone']) section {
    border-radius: 0;
    box-shadow: none;
  }

  /* Their light goes down slowly and is back at once. */
  .veil {
    position: absolute;
    inset: 0;
    background: var(--ground);
    opacity: 0;
    transition: opacity 0.3s;

    &.asleep {
      opacity: 0.5;
      transition: opacity 2.6s cubic-bezier(0.65, 0, 0.35, 1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .veil,
    .veil.asleep {
      transition: none;
    }
  }
</style>
