<script lang="ts">
  import { cubicInOut, cubicOut, linear } from 'svelte/easing';
  import { prefersReducedMotion, Tween } from 'svelte/motion';
  import Expected from './Expected.svelte';
  import { EXPECTED, type Place, placesOf, type Space } from './places';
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
  };
  let { names, space, speaker, writer, syllablesOf, isAsleep }: Props = $props();

  type Seat = { name: string; place: Place };
  type Stage = { space: Space; seats: Seat[] };

  const MOVE_MS = 1100;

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

  /** The heights change first and then the sides, so that nobody crosses anybody. Whoever is new
   * comes from the right. */
  function move(from: Stage, to: Stage): (at: number) => Stage {
    return (at) => {
      const high = cubicInOut(Math.min(1, (at * MOVE_MS) / 650));
      const wide = cubicInOut(Math.max(0, (at * MOVE_MS - 200) / 900));
      const seats = to.seats.map(({ name, place: end }): Seat => {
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

  /** Whoever types or clicks never waits. */
  function finish(): void {
    void stage.set(stage.target, { duration: 0 });
  }

  /** Two look at each other. More look at whoever speaks. */
  function lookOf(name: string, at: number): [number, number] {
    if (name === writer) return [0.1, 0.95];
    const isAbove = expected && expected.y > 0;
    if (isAbove && at === 0) return names.length === 1 ? [0.35, 0.4] : [0.15, 0.5];
    if (isAbove) return [0.2, -0.55];
    if (name === speaker) return [0.1, 0];
    if (names.length < 3) return names.length === 1 ? [0.55, 0] : [0.2, 0];
    return [0.45, 0];
  }
</script>

<svelte:window onkeydowncapture={finish} onpointerdowncapture={finish} />

<!-- Who is here and what they say stands on the table in words. -->
<svg aria-hidden="true">
  {#if expected}
    <svg x={expected.x} y={expected.y} width={expected.width} height={expected.height}>
      <rect class="ground" width={expected.width} height={expected.height} rx={expected.radius} />
      <Expected unit={expected.unit} x={expected.eyeX} y={expected.eyeY} />
    </svg>
  {/if}
  {#each stage.current.seats as { name, place }, at (name)}
    <svg x={place.x} y={place.y} width={place.width} height={place.height}>
      <rect class="ground" width={place.width} height={place.height} rx={place.radius} />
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
</style>
