<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import { getHers } from './hers';

  let { size = 30 }: { size?: number } = $props();

  const getThem = getHers();
  const hers = $derived(getThem());
</script>

{#if hers}
  <button
    class={{ news: hers.hasNews }}
    aria-label="{hers.me}, yours{hers.hasNews ? ', something new in another swarm' : ''}"
    onclick={hers.open}
  >
    <Bird name={hers.me} {size} grey={hers.isGrey} isMuted />
  </button>
{/if}

<style>
  button {
    position: relative;
    display: grid;
    flex: none;
    place-items: center;
    min-width: 44px;
    min-height: 44px;
  }

  /* Never orange: it is not for her that something is new there. */
  .news::after {
    position: absolute;
    top: 3px;
    right: 3px;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--text-2);
    box-shadow: 0 0 0 2.5px var(--list);
    content: '';
  }

  :global(header) > button {
    margin: 0 -7px 0 auto;
  }
</style>
