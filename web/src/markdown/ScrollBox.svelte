<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';

  let { name, children }: { name: string; children: Snippet } = $props();
</script>

<!-- WebKit does not focus a box because it scrolls: without a tab stop the keyboard cannot. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div role="group" aria-label={name} tabindex="0">{@render children()}</div>

<style>
  div {
    --fade: 0px;

    overflow-x: auto !important;
    mask-image: linear-gradient(to right, #000 calc(100% - var(--fade)), transparent);
    /* As long as something follows at the right. Without anything to scroll it does not run. */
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
