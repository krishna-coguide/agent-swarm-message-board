<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import type { Board } from '../board/board';
  import Offline, { type Connection, isCut, onlyOut } from '../parts/Offline.svelte';
  import { UNREACHED } from '../parts/silence';
  import type { Out } from '../silent';
  import { NUMBERS } from './Late.svelte';

  type Props = {
    board: Connection & Partial<Pick<Board, 'swarm'>>;
    /** All her boards, where the page is that of one swarm: it is named if another one can be
     * reached. */
    among?: readonly Connection[];
    /** Where the page is that of all her swarms (`outIn`). */
    out?: readonly Out[];
  };
  let { board, among = [], out = [] }: Props = $props();

  const names = $derived(out.map(({ swarm }) => swarm).join(' and '));
  let height = $state(0);
  /** Two lines have room, and a name is said whole or not at all. */
  const isNamed = $derived(out.length === 2 && height <= 36);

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
{#if isCut(board) || (out.length && !board.isOutdated)}
  <div role="status" {@attach staysClear}>
    {#if isCut(board)}
      <Offline {board} isPlain swarm={onlyOut(board, among)} />
    {:else if out.length === 1 && out[0]}
      {const { swarm, since } = $derived(out[0])}
      <Offline board={{ offlineSince: since, isOutdated: false }} isPlain {swarm} />
    {:else}
      <p>
        {#if out.length === 2}
          <span class="ruler" aria-hidden="true" bind:offsetHeight={height}>
            {names} <span class="whole">{UNREACHED}</span>
          </span>
        {/if}
        <span>
          {isNamed ? names : `${NUMBERS[out.length - 2] ?? out.length} swarms`}
          <span class="whole">{UNREACHED}</span>
        </span>
      </p>
    {/if}
  </div>
{/if}

<style>
  /* It lies over the end of what scrolls, which keeps its height free. If it took its height from that,
    the rows would slide when it goes. Two lines have room in it. */
  div {
    position: relative;
    display: flex;
    flex: none;
    align-items: center;
    width: var(--foot-width, auto);
    height: 44px;
    margin-top: -44px;
    padding: 2px 18px 0 24px;
    background: var(--foot-ground, var(--list));
    box-shadow:
      inset -1px 0 var(--foot-side, var(--edge)),
      inset 0 1px var(--edge);
    font-size: 13px;
    line-height: 18px;
  }

  p {
    position: relative;
    width: 100%;
    color: var(--text-1);
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  .whole {
    white-space: nowrap;
  }

  .ruler {
    position: absolute;
    inset-inline: 0;
    visibility: hidden;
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
