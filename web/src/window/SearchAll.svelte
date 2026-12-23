<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { searchIn } from '../router';

  type Props = {
    /** The only one that is searched here. */
    swarm: string;
    words: string;
    /** What she reads beside it: only the list changes. */
    open: number | null;
    /** A sentence follows, and no row. */
    isClose: boolean;
    /** She goes on typing in the field. */
    onclick: () => void;
  };
  let { swarm, words, open, isClose, onclick }: Props = $props();

  /** With one of these keys it opens elsewhere, and she stays here. */
  function press({ ctrlKey, metaKey, shiftKey, altKey }: MouseEvent): void {
    if (!(ctrlKey || metaKey || shiftKey || altKey)) onclick();
  }
</script>

<!-- The same whatever is found, so it stands still while she types. -->
<p class={{ close: isClose }}>
  <span>Only in {swarm}</span>
  <a href={searchIn(swarm, words, swarm, open)} onclick={press}>Search all swarms</a>
</p>

<style>
  p {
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

  :global([data-width='middle']) p {
    padding-inline: 20px 14px;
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
