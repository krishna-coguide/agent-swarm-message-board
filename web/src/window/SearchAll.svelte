<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { awaitField } from '../parts/keys';
  import { besideAll } from '../router';

  type Props = {
    /** The only one that is searched here. */
    swarm: string;
    words: string;
    /** What she reads beside it: only the list changes. */
    open: number | null;
    /** A sentence follows, and no row. */
    isClose: boolean;
    /** What is new, where the head has no place for it. The way to all of them stays where it is, or she
     * would press the wrong one. */
    fresh?: Snippet;
  };
  let { swarm, words, open, isClose, fresh }: Props = $props();

  /** She goes on typing there. With one of these keys it opens elsewhere, and she stays here. */
  function goOn({ ctrlKey, metaKey, shiftKey, altKey }: MouseEvent): void {
    if (!(ctrlKey || metaKey || shiftKey || altKey)) awaitField();
  }
</script>

<!-- The same whatever is found, so it stands still while she types. -->
<p class={{ close: isClose }}>
  <span class={{ covered: fresh }}>Only in {swarm}</span>
  <a href={besideAll(words, open === null ? null : swarm, open)} onclick={goOn}>
    Search all swarms
  </a>
  {#if fresh}<span class="fresh">{@render fresh()}</span>{/if}
</p>

<style>
  p {
    position: relative;
    display: flex;
    flex: none;
    flex-wrap: wrap;
    gap: 0 14px;
    padding: 0 20px 12px 24px;
    box-shadow: inset -1px 0 var(--edge);
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;

    &.close {
      padding-bottom: 6px;
    }
  }

  a {
    position: relative;
    margin-left: auto;
    color: var(--text-1);
    font-weight: 500;
    text-decoration: none;

    /* Larger to the finger than the words. */
    &::after {
      position: absolute;
      inset: -4px -7px;
      content: '';
    }
  }

  .covered {
    visibility: hidden;
  }

  .fresh {
    position: absolute;
    top: 0;
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) p {
    padding: 0 14px 7px 20px;

    > :is(a, span:not(.fresh)) {
      margin-block: 4px;
    }
  }

  :global([data-width='narrow']) p {
    padding-inline: 18px 12px;
  }

  :global([data-width='phone']) {
    p {
      padding: 0 18px 14px;
      box-shadow: none;

      &.close {
        padding-block: 6px;
      }
    }

    /* As high as a row of the finger, between the field and the first result. */
    a::after {
      inset-block: -12px -14px;
    }

    .close a::after {
      inset-block: -20px -6px;
    }
  }
</style>
