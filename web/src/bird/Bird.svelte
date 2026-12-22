<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { birdOf, muted } from './bird';
  import Head from './Head.svelte';

  type Props = {
    name: string;
    size: number;
    grey?: boolean;
    open?: number;
    /** Whoever stands round it can take its colours back, see `muted`. */
    isMuted?: boolean;
  };
  let { name, size, grey = false, open = 0, isMuted = false }: Props = $props();

  const id = $props.id();
  const paint = $derived(grey || isMuted ? muted : (colour: string) => colour);
  const ground = $derived(birdOf(name).colours.ground);
</script>

<!-- The name is always written beside it, and a screen reader should say it once. By `data-name` a large
     bird finds its small face when it flies there. -->
<svg
  class={{ grey }}
  data-name={name}
  width={size}
  height={size}
  viewBox="0 0 40 40"
  aria-hidden="true"
>
  <clipPath id="{id}-tile"><rect width="40" height="40" rx="10" /></clipPath>
  <g clip-path="url(#{id}-tile)">
    <rect width="40" height="40" fill={paint(ground)} />
    <Head {name} {open} {paint} />
    <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" class="edge" stroke={paint('#000000')} />
  </g>
</svg>

<style>
  /* So that a bird can pass from one to the other. */
  @property --full {
    syntax: '<percentage>';
    inherits: true;
    initial-value: 100%;
  }

  @property --clear {
    syntax: '<percentage>';
    inherits: true;
    initial-value: 100%;
  }

  @property --haze {
    syntax: '<color>';
    inherits: true;
    initial-value: #000;
  }

  svg {
    display: block;
    flex: none;
  }

  .grey {
    --full: 0%;
    --clear: 60%;
    --haze: rgb(127.5 127.5 127.5);

    opacity: 0.65;
  }

  .edge {
    fill: none;
    stroke-opacity: 0.1;
  }
</style>
