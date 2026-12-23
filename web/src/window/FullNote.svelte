<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Full } from './full';

  let { full }: { full: Full } = $props();
  const { reason, wayOn } = $derived(full);
</script>

{#if typeof wayOn === 'string'}
  <span>{reason}</span>
  <span class="way">{wayOn}</span>
{:else}
  <span>{reason}<i></i><a href={wayOn.href}>{wayOn.name}</a></span>
{/if}

<style>
  span {
    display: block;
    text-wrap: balance;
  }

  .way {
    color: var(--text-3);
  }

  /* Nothing of it is left where the link begins a line. */
  i::before {
    word-spacing: 10px;
    content: ' ';
  }

  a {
    position: relative;
    color: var(--text-1);
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
    /* The note below the name of a topic lets a press through to the rows. */
    pointer-events: auto;

    &:hover {
      text-decoration: underline;
    }

    /* Larger to the finger. */
    &::after {
      position: absolute;
      inset: -13px -8px;
      content: '';
    }
  }
</style>
