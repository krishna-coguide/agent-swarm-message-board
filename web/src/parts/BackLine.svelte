<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Icon from './Icon.svelte';

  /** `label` says where it leads. */
  let { label, go }: { label: string; go: () => void } = $props();
</script>

<!-- Above the head of a list, on the phone only: elsewhere the side stands beside it. -->
<button type="button" data-leads onclick={go}><Icon name="back" size={18} />{label}</button>

<style>
  button {
    display: none;
  }

  :global([data-width='phone']) button {
    display: flex;
    align-items: center;
    gap: 4px;
    width: fit-content;
    height: 48px;
    margin: 0 0 2px -8px;
    color: var(--text-2);
    font-size: 15px;
    font-weight: 500;
  }
</style>
