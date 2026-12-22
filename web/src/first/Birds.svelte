<script lang="ts">
  import { cubicInOut, cubicOut, linear } from 'svelte/easing';
  import { prefersReducedMotion, Tween } from 'svelte/motion';
  import { birdOf } from '../bird/bird';
  import Expected from './Expected.svelte';
  import { EXPECTED, type Place, placesOf, RADIUS, type Space } from './places';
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

  const MOVE_MS = 1100;
  const id = $props.id();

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
        prefersReducedMotion.current || !isSameSize(from.space, to.space) ? 0 : MOVE_MS,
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

  /** The heights change first and then the sides, so that nobody crosses anybody. Whoever is new
   * comes from the right. */
  function move(from: Stage, to: Stage): (at: number) => Stage {
    return (at) => {
      const high = cubicInOut(Math.min(1, (at * MOVE_MS) / 650));
      const wide = cubicInOut(Math.max(0, (at * MOVE_MS - 200) / 900));
      const seats = to.seats.map(({ name, place: end }): Sitting => {
        const known = from.seats.find((seat) => seat.name === name)?.place;
        const start = known ?? { ...end, x: to.space.width + 20 };
        // The second one has the free half for himself and comes straight away.
        const across = known || to.seats.length > 2 ? wide : cubicOut(at);
        const mix = (key: Exclude<keyof Place, 'facing'>, by: number) =>
          start[key] + (end[key] - start[key]) * by;
        const place = {
          x: mix('x', across),
          y: mix('y', high),
          width: mix('width', wide),
          height: mix('height', high),
          radius: mix('radius', wide),
          unit: mix('unit', wide),
          eyeX: mix('eyeX', wide),
          eyeY: mix('eyeY', high),
          facing: wide < 0.5 ? start.facing : end.facing,
        };
        return { name, place };
      });
      return { space: to.space, seats };
    };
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

  /** Two look at each other. More look at whoever speaks. */
  function lookOf(name: string, at: number): [number, number] {
    if (name === writer) return [0.1, 0.95];
    if (isStacked && at === 0) return names.length === 1 ? [0.35, 0.4] : [0.15, 0.5];
    if (isStacked) return [0.2, -0.55];
    if (name === speaker) return [0.1, 0];
    if (names.length < 3) return names.length === 1 ? [0.55, 0] : [0.2, 0];
    return [0.45, 0];
  }
</script>

<svelte:window onkeydowncapture={finish} onpointerdowncapture={finish} />

{#snippet nobody()}
  {#if expected}
    <svg
      class="expected"
      x={expected.x}
      y={expected.y}
      width={expected.width}
      height={expected.height}
    >
      <rect class="ground" width={expected.width} height={expected.height} rx={expected.radius} />
      <Expected unit={expected.unit} x={expected.eyeX} y={expected.eyeY} />
    </svg>
  {/if}
{/snippet}

<!-- Who is here and what they say stands on the table in words. -->
<svg aria-hidden="true">
  {#if !origin}{@render nobody()}{/if}
  {#each seats as { name, place }, at (name)}
    <svg x={place.x} y={place.y} width={place.width} height={place.height}>
      <clipPath id="{id}-{name}">
        <rect width={place.width} height={place.height} rx={place.radius} />
      </clipPath>
      <g clip-path="url(#{id}-{name})">
        <rect
          class="ground"
          width={place.width}
          height={place.height}
          style:fill={groundOf(name)}
        />
        <Sitter
          {name}
          {place}
          look={lookOf(name, at)}
          syllables={syllablesOf(name)}
          {isAsleep}
          blinksEvery={3800 + ((at * 870) % 2600)}
        />
      </g>
    </svg>
  {/each}
  {#if origin}{@render nobody()}{/if}
</svg>

<style>
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .ground {
    fill: var(--sheet);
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
