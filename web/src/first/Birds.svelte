<script lang="ts">
  import { untrack } from 'svelte';
  import { cubicInOut, cubicOut, linear } from 'svelte/easing';
  import { prefersReducedMotion, Tween } from 'svelte/motion';
  import { birdOf } from '../bird/bird';
  import Expected from './Expected.svelte';
  import { EXPECTED, GAP, looksOf, type Place, placesOf, RADIUS, type Space } from './places';
  import type { Seat } from './seat';
  import Sitter from './Sitter.svelte';

  type Props = {
    names: string[];
    space: Space;
    /** Whose sentence stands on the table. */
    speaker: string | null;
    /** Who looks down at the line. */
    writer: string | null;
    syllablesOf: (name: string) => number;
    isAsleep: boolean;
    /** Her small tile in the hall of the door while the room grows out of it, and how far it has. */
    origin: { tile: Seat; at: number } | null;
  };
  let { names, space, speaker, writer, syllablesOf, isAsleep, origin }: Props = $props();

  type Sitting = { name: string; place: Place };
  type Stage = { space: Space; seats: Sitting[] };

  const SECOND_MS = 1100;
  const MOVE_MS = 950;

  const isSameSize = (one: Space, other: Space) =>
    one.width === other.width && one.height === other.height;

  const stage = Tween.of<Stage>(
    () => {
      const places = placesOf(names, space, speaker);
      return { space, seats: names.map((name, at) => ({ name, place: places[at] as Place })) };
    },
    {
      // Only people move. When the window changes its size everything just stands in its place.
      duration: (from, to) =>
        prefersReducedMotion.current || !isSameSize(from.space, to.space)
          ? 0
          : to.seats.length > 2
            ? MOVE_MS
            : SECOND_MS,
      easing: linear,
      interpolate: move,
    },
  );
  // It stays until the second one covers it.
  const expected = $derived(
    names.length < 3 ? placesOf([names[0] ?? EXPECTED, EXPECTED], space, null)[1] : undefined,
  );

  /** The two of them one above the other, each in a tile. */
  const isStacked = $derived(expected !== undefined && expected.y > 0);

  /** Walls and birds go by one clock: so there is always the same gap between two of them, and no
   * edge cuts off a beak. */
  function move(from: Stage, to: Stage): (at: number) => Stage {
    return (at) => {
      // The second one has the free half for himself and comes straight away.
      const by = to.seats.length > 2 ? cubicInOut(at) : cubicOut(at);
      const seats = to.seats.map(({ name, place: end }): Sitting => {
        const known = from.seats.find((seat) => seat.name === name)?.place;
        const start = known ?? { ...end, ...entranceOf(end, from, to) };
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
        return { name, place };
      });
      return { space: to.space, seats };
    };
  }

  /** A new row rises from behind the table, and the walls above give way. Into a row one comes from
   * his side. */
  function entranceOf(end: Place, from: Stage, { space: { width }, seats }: Stage): Partial<Place> {
    if (seats.length < 3) return { x: width + 20 };
    const below = Math.max(...from.seats.map(({ place }) => place.y + place.height)) + GAP;
    const second = from.seats[1]?.place;
    // The third shares the half of the second one.
    if (seats.length === 3 && second?.x) return { x: second.x, width: second.width, y: below };
    if (end.width === width) return { y: below };
    return { x: end.x === 0 ? -end.width - GAP : width + GAP };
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
    return stage.current.seats.slice(0, 1).map(({ name, place }) => ({
      name,
      place: growing(name, tile, place, at),
    }));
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
  const GREET_MS = MOVE_MS + 750;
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
    return looksOf(names, placesOf(names, space, speaker), seen);
  });

  /** Two look at each other. More look at whoever speaks. */
  function lookOf(name: string, at: number): [number, number] {
    if (name === writer) return [0.1, 0.95];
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
  {#each seats as { name, place }, at (name)}
    <svg
      data-bird={name}
      width={place.width}
      height={place.height}
      style:left="{place.x}px"
      style:top="{place.y}px"
      style:border-radius="{place.radius}px"
      style:background={groundOf(name)}
    >
      <Sitter
        {name}
        {place}
        look={lookOf(name, at)}
        syllables={syllablesOf(name)}
        {isAsleep}
        blinksEvery={3800 + ((at * 870) % 2600)}
      />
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
