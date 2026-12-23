<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { ageOf } from './age';
  import { getNow } from './clock.svelte';

  let { at }: { at: number } = $props();

  const now = getNow();
  const date = $derived(new Date(at * 1000));
</script>

<time datetime={date.toISOString()} title={date.toLocaleString('en-GB')}>
  {ageOf(at, now())}
</time>

<style>
  time {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
