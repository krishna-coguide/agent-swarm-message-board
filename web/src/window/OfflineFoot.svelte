<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Offline, { type Connection, isCut } from '../parts/Offline.svelte';

  let { board }: { board: Connection } = $props();

  /** What gets the focus by key comes out from behind it. Firefox alone minds the `scroll-padding` only
   * for what was wholly out of sight. A press by hand must not move what it meets. */
  const staysClear: Attachment<HTMLElement> = (line) => {
    const page = line.parentElement;
    const clear = ({ target }: FocusEvent) => {
      if (target instanceof HTMLElement && target.matches(':is(a, button):focus-visible'))
        target.scrollIntoView({ block: 'nearest' });
    };
    page?.addEventListener('focusin', clear);
    return () => page?.removeEventListener('focusin', clear);
  };
</script>

<!-- At the foot of a list or a page. Not in the head, where a name can have any length, and not among the
  rows, or it would scroll away with them. -->
{#if isCut(board)}
  <div role="status" {@attach staysClear}><Offline {board} isPlain /></div>
{/if}

<style>
  /* It lies over the end of what scrolls, which keeps its height free. If it took its height from that,
    the rows would slide when it goes. */
  div {
    position: relative;
    flex: none;
    width: var(--foot-width, auto);
    height: 44px;
    margin-top: -44px;
    padding: 13px 18px 13px 24px;
    background: var(--foot-ground, var(--list));
    box-shadow:
      inset -1px 0 var(--foot-side, var(--edge)),
      inset 0 1px var(--edge);
    line-height: 18px;
  }

  :global([data-width='middle']) div,
  :global([data-width='narrow']) div {
    padding-inline: 20px 14px;
  }

  :global([data-width='phone']) div {
    padding-inline: 18px;
    box-shadow: inset 0 1px var(--edge);
  }
</style>
