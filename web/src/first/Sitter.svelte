<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { cubicInOut, linear } from 'svelte/easing';
  import { prefersReducedMotion, Tween } from 'svelte/motion';
  import LargeBird from '../bird/LargeBird.svelte';
  import { AT_ONCE_MS } from './atOnce';
  import type { Place } from './places';

  type Props = {
    name: string;
    place: Place;
    /** Where the pupil goes, in units of the grid. */
    look: [number, number];
    /** How many syllables this bird has said so far, those of a line in the making among them. */
    syllables: number;
    isAsleep: boolean;
    /** How long it keeps its eyes open, in ms. */
    blinksEvery: number;
  };
  let { name, place, look, syllables, isAsleep, blinksEvery }: Props = $props();

  const SYLLABLE_MS = 240;
  const LONGEST_MS = 1500;
  const BLINK_MS = 180;
  // Falling asleep: two nods, and then the lid closes.
  const DOZE_MS = 2850;
  const WAKE_MS = 140;
  const NODS = [
    [900, 340],
    [1800, 500],
  ] as const;
  const CLOSES_AT_MS = 2550;

  const still = () => prefersReducedMotion.current;

  const eye = Tween.of(() => look, {
    duration: () => (still() ? AT_ONCE_MS : 300),
    easing: cubicInOut,
  });

  // Between two whole numbers the beak opens and closes once.
  const spoken = Tween.of(() => syllables, {
    duration: (from, to) =>
      still() || to <= from ? AT_ONCE_MS : Math.min(LONGEST_MS, (to - from) * SYLLABLE_MS),
    easing: linear,
  });
  const open = $derived(11 * Math.abs(Math.sin(Math.PI * spoken.current)) ** 0.6);

  let blinks = $state(0);
  const blink = Tween.of(() => blinks, { duration: BLINK_MS, easing: linear });
  const wink = $derived(0.06 + 0.94 * (2 * (blink.current % 1) - 1) ** 2);

  $effect(() => {
    if (isAsleep || still()) return;
    const timer = setInterval(() => (blinks += 1), blinksEvery);
    return () => clearInterval(timer);
  });

  const doze = Tween.of(() => (isAsleep ? 1 : 0), {
    duration: (from, to) => (still() ? AT_ONCE_MS : to > from ? DOZE_MS : WAKE_MS),
    easing: linear,
  });
  const shut = $derived.by(() => {
    if (!isAsleep) return doze.current;
    const passed = doze.current * DOZE_MS - CLOSES_AT_MS;
    return Math.min(1, Math.max(0, passed / (DOZE_MS - CLOSES_AT_MS)));
  });
  const nod = $derived.by(() => {
    if (!isAsleep) return 0;
    const passed = doze.current * DOZE_MS;
    return Math.max(
      ...NODS.map(([at, takes]) =>
        passed > at && passed < at + takes ? Math.sin((Math.PI * (passed - at)) / takes) : 0,
      ),
    );
  });
</script>

<!-- The eye never stands half closed: that looks cross. -->
<LargeBird
  {name}
  raised={1}
  unit={place.unit}
  x={place.eyeX}
  y={place.eyeY}
  facing={place.facing}
  look={eye.current}
  {open}
  lid={(1 - 0.94 * Math.min(1, shut * 2)) * (1 - 0.94 * nod) * wink}
  asleep={shut > 0.5}
  room={(place.facing === 'right' ? place.eyeX : place.width - place.eyeX) / place.unit}
/>
