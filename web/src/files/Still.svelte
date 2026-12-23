<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { groundOf } from './ground';
  import type { Motion } from './motion.svelte';

  type Props = {
    motion: Motion;
    width: number;
    height: number;
    alt: string;
    /** What stands around it says how large it is, and not the picture itself. */
    fills?: boolean;
  };
  let { motion, width, height, alt, fills = false }: Props = $props();

  let shownWidth = $state(0);
  let shownHeight = $state(0);
  // As many points as are seen, or a large one is drawn small without its fine lines.
  const scale = $derived(fills ? Math.min(1, (shownWidth * devicePixelRatio) / width) : 1);

  const ground = $derived(motion.still && groundOf(motion.still));

  let film = $state<HTMLImageElement>();

  /** With its own ground, or the first frame would be seen through it. */
  function begin() {
    if (film) film.style.background = ground ?? '';
    motion.begin();
  }

  /** Asked for only when it is nearly in sight, as the browser does it for the others. */
  function ask(canvas: HTMLCanvasElement) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.at(-1)?.isIntersecting) void motion.load();
      },
      // The post scrolls in a room of its own.
      { rootMargin: '1000px', scrollMargin: '1000px' },
    );
    observer.observe(canvas);
    return () => observer.disconnect();
  }

  function draw(canvas: HTMLCanvasElement) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    if (!context || !motion.still) return;
    context.imageSmoothingQuality = 'high';
    context.drawImage(motion.still, 0, 0, canvas.width, canvas.height);
  }
</script>

<canvas
  style:background={ground}
  bind:offsetWidth={shownWidth}
  bind:offsetHeight={shownHeight}
  {@attach ask}
  {@attach draw}
>
  {alt}
</canvas>
{#if motion.running}
  <!-- It lies exactly over the first frame, so nothing is empty until it begins. -->
  <img
    bind:this={film}
    src={motion.running}
    alt=""
    style:width="{shownWidth}px"
    style:height="{shownHeight}px"
    style:margin-top="{-shownHeight}px"
    onload={begin}
    onerror={() => motion.lose()}
  />
{/if}

<style>
  canvas,
  img {
    display: block;
    border-radius: inherit;
  }

  img {
    position: relative;
    flex: none;
  }
</style>
