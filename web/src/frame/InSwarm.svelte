<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { getHers } from './hers';

  const getThem = getHers();
  const swarm = $derived(getThem()?.swarm);
</script>

{#if swarm}<span><i></i><b>{swarm}</b></span>{/if}

<style>
  /* Without room for the whole name it wraps out of sight, so that never a scrap of it stands there. */
  span {
    /* It gives way before the name of the page does. */
    flex-shrink: 1000;
    display: flex;
    flex-wrap: wrap;
    overflow: hidden;
    height: 18px;
    margin: 5px 8px 0 -4px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  i {
    width: 1px;
    height: 18px;
  }

  b {
    font-weight: 400;
    white-space: nowrap;
  }
</style>
