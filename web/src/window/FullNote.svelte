<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Full } from './full';

  let { full }: { full: Full } = $props();
</script>

<span>{full.reason}</span>
{#if full.wayOn}<span class="way">{full.wayOn}</span>{/if}

<style>
  span {
    display: block;
    text-wrap: balance;
  }

  .way {
    color: var(--text-3);
  }
</style>
