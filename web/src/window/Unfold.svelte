<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../parts/Icon.svelte';

  type Props = {
    onclick: () => void;
    /** How many of them stand in the rest. */
    files?: number;
    /** Other words, for something else that opens. */
    children?: Snippet;
  };
  let { onclick, files = 0, children }: Props = $props();

  const what = $derived(files ? `, ${files} ${files === 1 ? 'file' : 'files'}` : '');
</script>

<button type="button" {onclick}>
  {#if children}{@render children()}{:else}Read the rest{what}<Icon name="unfold" />{/if}
</button>

<style>
  button {
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--text-1);
    font-size: 14px;
    font-weight: 550;
    line-height: 20px;
    white-space: nowrap;

    &:hover {
      color: var(--text-2);
    }
  }

  :global([data-width='phone']) button {
    min-height: 40px;
  }
</style>
