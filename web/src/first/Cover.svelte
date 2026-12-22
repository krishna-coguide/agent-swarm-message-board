<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { cubicInOut, linear } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import { HOME_MS } from './ways';

  type Props = {
    /** What lies over the window so many ms after it began. */
    children: Snippet<[ms: number]>;
    onend: () => void;
  };
  let { children, onend }: Props = $props();

  // Once everybody is home the window comes through.
  const FADE_MS = 150;
  const passed = new Tween(0, { duration: HOME_MS + FADE_MS, easing: linear });
  // With the first frame the whole window is drawn, which can take long. The way begins after it, or
  // nobody would see from where each one sets off.
  onMount(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => void passed.set(HOME_MS + FADE_MS).then(() => onend()));
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<!-- The window stands under it, whole and untouched, and hears every key: to take this away is all it
     needs, at any moment. A press on what is drawn over it does not reach it: she cannot see what she
     would press. All of it stands in words in the window. -->
<div
  aria-hidden="true"
  style:opacity={1 - cubicInOut(Math.max(0, (passed.current - HOME_MS) / FADE_MS))}
>
  {@render children(Math.min(HOME_MS, passed.current))}
</div>

<style>
  div {
    position: fixed;
    inset: 0;
    z-index: 2;
    overflow: hidden;
    pointer-events: none;
  }
</style>
