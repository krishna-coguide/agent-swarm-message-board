<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import { cubicInOut, cubicOut, linear } from 'svelte/easing';
  import { prefersReducedMotion, Tween } from 'svelte/motion';
  import { birdOf } from '../bird/bird';
  import { AT_ONCE_MS } from './atOnce';
  import Expected from './Expected.svelte';
  import {
    EXPECTED,
    GAP,
    lookAt,
    looksOf,
    type Place,
    placesOf,
    RADIUS,
    type Space,
    type Thing,
  } from './places';
  import type { Seat } from './seat';
  import Sitter from './Sitter.svelte';

  type Props = {
    names: string[];
    space: Space;
    /** Lies on the table, and everybody looks at it. */
    thing: Thing | null;
    /** Only she sees it so far, and whoever spoke looks at her. */
    hers: Thing | null;
    /** Who has spoken, one after the other. The sentence of the last one stands on the table. */
    speakers: string[];
    /** Who looks down at the line. */
    writer: string | null;
    syllablesOf: (name: string) => number;
    isAsleep: boolean;
    /** Her small tile in the hall of the door while the room grows out of it, and how far it has. */
    origin: { tile: Seat; at: number } | null;
  };
  let { names, space, thing, hers, speakers, writer, syllablesOf, isAsleep, origin }: Props =
    $props();

  const speaker = $derived(speakers.at(-1) ?? null);

  let seated = 0;
  let still: string | null = null;
  /** A large bird never turns over in sight. On the phone the second one sits at his sentence already
   * when the third comes, and looks on to the left as long as he has the word. */
  const places = $derived.by(() => {
    if (space.isPhone && seated === 2 && names.length === 3) still = speaker;
    seated = names.length;
    if (still !== speaker) still = null;
    return placesOf(names, space, speakers).map((place, at): Place => {
      if (at === 0 || names[at] !== still) return place;
      return { ...place, facing: 'left', eyeX: place.width - place.eyeX };
    });
  });

  type Sitting = { key: string; name: string; place: Place; opacity: number };
  type Stage = { space: Space; seats: Sitting[] };

  const SECOND_MS = 1100;
  const COME_MS = 700;
  const CHANGE_MS = 500;

  const isSameSize = (one: Space, other: Space) =>
    one.width === other.width && one.height === other.height;

  const stage = Tween.of<Stage>(
    () => ({ space, seats: names.map((name, at) => sitting(name, places[at] as Place)) }),
    {
      // When the window changes its size everything just stands in its place.
      duration: (from, to) => {
        if (prefersReducedMotion.current || !isSameSize(from.space, to.space)) return AT_ONCE_MS;
        if (to.seats.length < 3) return SECOND_MS;
        return to.seats.length > from.seats.length ? COME_MS : CHANGE_MS;
      },
      easing: linear,
      interpolate: move,
    },
  );
  // It stays until the second one covers it.
  const expected = $derived(
    names.length < 3 ? placesOf([names[0] ?? EXPECTED, EXPECTED], space, [])[1] : undefined,
  );

  /** The two of them one above the other, each in a tile. */
  const isStacked = $derived(expected !== undefined && expected.y > 0);

  function sitting(name: string, place: Place): Sitting {
    return { key: name, name, place, opacity: 1 };
  }

  function move(from: Stage, to: Stage): (at: number) => Stage {
    const isMore = to.seats.length > from.seats.length;
    if (to.seats.length < 3) return (at) => ({ ...to, seats: widen(from, to, cubicOut(at)) });
    const { name: next } = largest(to.seats);
    const [first, second] = from.seats;
    // Two sit side by side in a wide room. In a high one the lower one sits at the sentence.
    const isPair = from.seats.length === 2;
    const isAcross = isPair && second?.place.y === 0;
    const last = isAcross ? next : isPair ? second?.name : largest(from.seats).name;
    const seatsAt = (ms: number): Sitting[] => {
      if (isAcross && next !== first?.name) return split(from, to, next, ms);
      if (last !== next) return change(from, to, last, next, ms);
      return isMore ? come(from, to, ms) : widen(from, to, cubicOut(part(ms, 0, CHANGE_MS)));
    };
    return (at) => ({ ...to, seats: seatsAt(at * (isMore ? COME_MS : CHANGE_MS)) });
  }

  const largest = (seats: Sitting[]) =>
    seats.reduce((one, other) =>
      other.place.width * other.place.height > one.place.width * one.place.height ? other : one,
    );
  const part = (ms: number, start: number, end: number) =>
    Math.min(1, Math.max(0, (ms - start) / (end - start)));
  /** Behind the lower edge of its tile, which stays. */
  const down = (seat: Sitting, by: number): Sitting => {
    const { place } = seat;
    return {
      ...seat,
      place: { ...place, eyeY: place.eyeY + by * (place.height + 4 * place.unit) },
    };
  };
  const rising = (seat: Sitting, ms: number, start: number, end: number) =>
    down(seat, 1 - cubicOut(part(ms, start, end)));
  const sinking = (seat: Sitting, ms: number, end: number) => down(seat, part(ms, 0, end) ** 1.7);

  /** In the large seat one sits down and then the other stands up. No tile moves, and there are
   * never two in one. */
  function change(
    from: Stage,
    to: Stage,
    last: string | undefined,
    next: string,
    ms: number,
  ): Sitting[] {
    if (ms < 170) {
      return from.seats.map((seat) => {
        if (seat.name === last) return sinking(seat, ms, 170);
        return seat.name === next ? { ...seat, opacity: 1 - part(ms, 110, 170) } : seat;
      });
    }
    return to.seats.map((seat) => {
      if (seat.name === next) return rising(seat, ms, 170, 500);
      return seat.name === last ? { ...seat, opacity: part(ms, 170, 230) } : seat;
    });
  }

  /** The walls make room, and whoever comes rises in his. */
  function come(from: Stage, to: Stage, ms: number): Sitting[] {
    return widen(from, to, cubicInOut(part(ms, 0, 420))).map((seat) =>
      from.seats.some(({ name }) => name === seat.name) ? seat : rising(seat, ms, 210, 700),
    );
  }

  /** From two halves to a large seat and two small ones. Whoever speaks changes sides, and comes up
   * on the one while he goes on the other: so the room is never empty. */
  function split(from: Stage, to: Stage, next: string, ms: number): Sitting[] {
    const isHere = ({ name }: Sitting) => from.seats.some((seat) => seat.name === name);
    if (ms < 240) {
      return from.seats.map((seat) => (seat.name === next ? seat : sinking(seat, ms, 240)));
    }
    if (ms < 320) {
      const before = from.seats.filter(({ name }) => name === next);
      return [
        ...before.map((seat) => ({ ...seat, key: 'leaves', opacity: 1 - part(ms, 240, 320) })),
        ...to.seats.filter(({ name }) => name === next).map((seat) => rising(seat, ms, 240, 700)),
      ];
    }
    return to.seats.map((seat) => {
      if (seat.name === next) return rising(seat, ms, 240, 700);
      return isHere(seat) ? { ...seat, opacity: part(ms, 320, 410) } : rising(seat, ms, 320, 700);
    });
  }

  /** Walls and birds go by one clock: so there is always the same gap between two of them, and no
   * edge cuts off a beak. */
  function widen(from: Stage, to: Stage, by: number): Sitting[] {
    return to.seats.map((seat): Sitting => {
      const { name, place: end } = seat;
      const known = from.seats.find((other) => other.name === name)?.place;
      const start = known ?? { ...end, ...entranceOf(end, to.space.width, to.seats.length) };
      const mix = (key: Exclude<keyof Place, 'facing'>) =>
        start[key] + (end[key] - start[key]) * by;
      const place = {
        x: mix('x'),
        y: mix('y'),
        width: mix('width'),
        height: mix('height'),
        radius: mix('radius'),
        unit: mix('unit'),
        eyeX: mix('eyeX'),
        eyeY: mix('eyeY'),
        facing: by < 0.5 ? start.facing : end.facing,
      };
      return { ...seat, place };
    });
  }

  /** The third has his below hers, the sixth begins a row on top, and all others come into a row. */
  function entranceOf(end: Place, width: number, count: number): Partial<Place> {
    if (count < 3) return { x: width + 20 };
    if (count === 3) return { y: end.y + end.height, height: 0 };
    return count === 6 ? { y: -end.height - GAP } : { x: width + GAP };
  }

  /** From a small tile to the place in the room. Bird and tile grow as one thing, by equal factors:
   * by equal steps she would slide into a corner of it. */
  function growing(name: string, tile: Seat, end: Place, at: number): Place {
    const { stance } = birdOf(name);
    const one = tile.size / 40;
    const small = one * stance.scale;
    const unit = small * (end.unit / small) ** at;
    const by = (unit - small) / (end.unit - small);
    const mix = (start: number, stop: number) => start + (stop - start) * by;
    const [left, top] = [tile.x - tile.size / 2, tile.y - tile.size / 2];
    const [x, y] = [mix(left, end.x), mix(top, end.y)];
    return {
      x,
      y,
      // With nobody beside her it becomes the whole room.
      width: mix(left + tile.size, isStacked ? end.x + end.width : space.width) - x,
      height: mix(top + tile.size, end.y + end.height) - y,
      radius: mix(tile.size / 4, RADIUS),
      unit,
      eyeX: mix(left + (21.5 * stance.scale + stance.x) * one, end.x + end.eyeX) - x,
      eyeY: mix(top + (19.5 * stance.scale + stance.y) * one, end.y + end.eyeY) - y,
      facing: end.facing,
    };
  }

  const seats = $derived.by(() => {
    if (!origin) return stage.current.seats;
    const { tile, at } = origin;
    return stage.current.seats
      .slice(0, 1)
      .map((seat) => ({ ...seat, place: growing(seat.name, tile, seat.place, at) }));
  });
  /** Small it has a colour of its own, and growing it gives that up: no large ground is coloured. */
  function groundOf(name: string): string | null {
    if (!origin) return null;
    const given = 100 * cubicInOut(Math.min(1, Math.max(0, (origin.at - 0.08) / 0.45)));
    return `color-mix(in oklab, var(--sheet) ${given}%, ${birdOf(name).colours.ground})`;
  }

  /** Whoever types or clicks never waits. */
  function finish(): void {
    void stage.set(stage.target, { duration: 0 });
  }

  // Whoever comes is looked at first, and then again whoever spoke last.
  const GREET_MS = COME_MS + 750;
  const count = $derived(names.length);
  let known = untrack(() => count);
  let isGreeted = $state(true);
  $effect(() => {
    const isMore = count > known;
    known = count;
    if (!isMore || prefersReducedMotion.current) return;
    isGreeted = false;
    const timer = setTimeout(() => (isGreeted = true), GREET_MS);
    return () => clearTimeout(timer);
  });
  const looks = $derived.by(() => {
    const seen = isGreeted && speaker ? speaker : (names.at(-1) ?? '');
    return looksOf(names, places, seen, speakers.at(-2));
  });

  /** What was heard of each before anybody moved: whoever comes up speaks once he is there. Without a
   * prototype, or somebody called 'constructor' would stand in it from the start. */
  const heard: Record<string, number> = Object.create(null);
  function syllablesOnce(name: string): number {
    const isMoving = stage.current !== stage.target && name !== writer;
    return (heard[name] = (isMoving ? heard[name] : undefined) ?? syllablesOf(name));
  }

  /** Two look at each other. More look at whoever speaks. */
  function lookOf(name: string): [number, number] {
    const at = names.indexOf(name);
    const place = places[at];
    if (at === 0 && hers && place) return lookAt(place, hers, space.isPhone);
    if (name === writer) return [0.1, 0.95];
    if (thing && isGreeted && place && !(hers && name === speaker))
      return lookAt(place, thing, space.isPhone);
    if (isStacked && at === 0) return names.length === 1 ? [0.35, 0.4] : [0.15, 0.5];
    if (isStacked) return [0.2, -0.55];
    if (names.length > 2) return looks[at] ?? [0.45, 0];
    if (name === speaker) return [0.1, 0];
    return names.length === 1 ? [0.55, 0] : [0.2, 0];
  }
</script>

<svelte:window onkeydowncapture={finish} onpointerdowncapture={finish} />

{#snippet nobody()}
  {#if expected}
    <svg
      class="expected"
      width={expected.width}
      height={expected.height}
      style:left="{expected.x}px"
      style:top="{expected.y}px"
      style:border-radius="{expected.radius}px"
    >
      <Expected unit={expected.unit} x={expected.eyeX} y={expected.eyeY} />
    </svg>
  {/if}
{/snippet}

<!-- Who is here and what they say stands on the table in words. Each has a box of its own, which
     flies by itself when the room becomes the window. -->
<div aria-hidden="true" class={{ tiles: names.length > 2 }}>
  {#if !origin}{@render nobody()}{/if}
  {#each seats as { key, name, place, opacity }, at (key)}
    <svg
      data-bird={key === name ? name : undefined}
      data-look={lookOf(name).join(' ')}
      width={place.width}
      height={place.height}
      style:left="{place.x}px"
      style:top="{place.y}px"
      style:border-radius="{place.radius}px"
      style:background={groundOf(name)}
    >
      <g {opacity}>
        <Sitter
          {name}
          {place}
          look={lookOf(name)}
          syllables={syllablesOnce(name)}
          {isAsleep}
          blinksEvery={3800 + ((at * 870) % 2600)}
        />
      </g>
    </svg>
  {/each}
  {#if origin}{@render nobody()}{/if}
</div>

<style>
  svg {
    position: absolute;
    overflow: hidden;
    background: var(--sheet);
  }

  /* Whoever comes is seen only inside the room. */
  .tiles {
    position: absolute;
    inset: 0;
    clip-path: inset(-1px round 12px);

    /* From three on each has a wall, and by night its edge is seen. It keeps the gap round it, also
       while it passes before another. */
    svg {
      box-shadow:
        0 0 0 1px light-dark(transparent, var(--edge)),
        0 0 0 7px var(--ground);
    }
  }

  /* Somebody is expected only when her tile is nearly the room. */
  :global(.arriving) .expected {
    animation: appear 0.35s 2.52s backwards;
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }
</style>
