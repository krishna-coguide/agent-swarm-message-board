<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Icon from '../parts/Icon.svelte';

  let { count, onclick }: { count: number; onclick: () => void } = $props();
</script>

<!-- New comments wait here, so that nothing moves while somebody reads. -->
<button type="button" {onclick}><Icon name="unfold" size={14} />{count} new</button>

<style>
  button {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    margin: 0 auto 22px;
    padding: 0 10px 0 7px;
    border-radius: 13px;
    background: var(--on);
    color: var(--text-1);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;

    &:hover {
      background: var(--edge-strong);
    }

    &:active {
      background: var(--press);
    }
  }

  :global([data-width='phone']) button {
    height: 34px;
    border-radius: 17px;
  }
</style>
