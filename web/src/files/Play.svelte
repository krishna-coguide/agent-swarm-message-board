<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Motion } from './motion.svelte';

  let { motion, describedby }: { motion: Motion; describedby?: string } = $props();

  const seconds = $derived(motion.length && Math.max(1, Math.round(motion.length / 1000)));
</script>

{#if !motion.source}
  <!-- One button, so that the focus stays while its word changes. -->
  <button
    type="button"
    aria-describedby={describedby}
    onclick={() => (motion.running ? motion.stop() : motion.play())}
  >
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d={motion.running ? 'M1 1h8v8H1Z' : 'M1.5 .8v8.4L9 5Z'} />
    </svg>{motion.running ? 'Stop' : 'Play'}
  </button>
  {#if seconds}<span>{seconds} s</span>{/if}
{/if}

<style>
  svg {
    margin-right: 6px;
    fill: currentColor;
  }

  span {
    margin-left: 8px;
    color: var(--text-3);
  }
</style>
