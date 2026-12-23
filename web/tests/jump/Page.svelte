<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Finished from '../../src/jump/Finished.svelte';

  let { name, width }: { name: string | null; width: number } = $props();
  let typed = $state('');
</script>

<div style:width="{width}px">
  <Finished {typed} {name}><input bind:value={typed} aria-label="Search" /></Finished>
</div>

<style>
  div {
    display: flex;
    height: 34px;
  }

  input {
    outline: 0;
    color: var(--text-1);
  }
</style>
