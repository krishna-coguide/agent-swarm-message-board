<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = {
    typed: string;
    /** Where Enter goes. */
    name: string | null;
    /** The field, which only ever holds what she typed. */
    children: Snippet;
  };
  let { typed, name, children }: Props = $props();

  const rest = $derived(
    typed && name?.toLowerCase().startsWith(typed.toLowerCase()) ? name.slice(typed.length) : '',
  );
</script>

<span class="finished">
  {@render children()}
  <span class="copy" aria-hidden="true"><span>{typed}</span><span class="rest">{rest}</span></span>
</span>

<style>
  .finished {
    display: grid;
    flex: 1;
    align-items: center;
    min-width: 0;

    > :global(input),
    > .copy {
      grid-area: 1 / 1;
      min-width: 0;
    }
  }

  /* One line high: a rest that has no room beside what is typed goes into the next one, unseen. */
  .copy {
    display: flex;
    flex-wrap: wrap;
    overflow: hidden;
    height: 1lh;
    pointer-events: none;
    white-space: pre;

    > :first-child {
      visibility: hidden;
    }
  }

  .rest {
    color: var(--text-3);
  }
</style>
