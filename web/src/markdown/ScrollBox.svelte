<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';

  let { name, children }: { name: string; children: Snippet } = $props();
</script>

<!-- Safe.svelte makes it a tab stop where it scrolls. -->
<div class="scroll-box" role="group" aria-label={name}>{@render children()}</div>

<style>
  /* A formula in a sentence that is too wide gets it from Safe.svelte. */
  :global(.scroll-box) {
    overflow-x: auto !important;
  }

  /* As long as something follows at the right. Not on those with nothing to scroll: beside thousands
     of these Chromium needs 0.3 ms to measure one box. */
  :global(.scroll-box[tabindex]) {
    --fade: 0px;

    mask-image: linear-gradient(to right, #000 calc(100% - var(--fade)), transparent);
    animation: end linear both;
    animation-timeline: scroll(self inline);
    animation-range: calc(100% - 56px) 100%;
  }

  @property --fade {
    syntax: '<length>';
    inherits: false;
    initial-value: 0px;
  }

  @keyframes end {
    from {
      --fade: 56px;
    }
  }
</style>
