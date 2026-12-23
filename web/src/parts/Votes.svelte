<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { Votes } from '../wire';

  /** One number for an item, the balance, on the side that leads. */
  export function balanceOf({ up, down, mine }: Votes) {
    const side: 'up' | 'down' = up < down ? 'down' : 'up';
    return { side, count: Math.abs(up - down), isMine: mine === side };
  }

  /** Said in words of a sentence, never of whoever wrote it. One vote alone is not most. */
  export const isDisputed = ({ up, down }: Votes) => down > up && down > 1;
</script>

<script lang="ts">
  import type { Board } from '../board/board';
  import { isRepeated } from './double';
  import Icon from './Icon.svelte';

  let { board, item, votes }: { board: Board; item: number; votes: Votes } = $props();

  const balance = $derived(balanceOf(votes));
  const countAt = (side: 'up' | 'down') => (balance.side === side && balance.count) || '';

  /** A second press takes it back. */
  export function press(vote: 'up' | 'down') {
    if (board.offlineSince !== null) return;
    void board.ask({ type: 'vote', item, vote: votes.mine === vote ? 'none' : vote });
  }
</script>

<span class="vote">
  {#each ['up', 'down'] as const as side (side)}
    <button
      type="button"
      data-key={side === 'up' ? 'u' : 'd'}
      class={{ mine: votes.mine === side }}
      aria-label="{side === 'up' ? 'Agree' : 'Disagree'}{countAt(side) && `, ${countAt(side)}`}"
      aria-pressed={votes.mine === side}
      disabled={board.offlineSince !== null}
      onclick={() => {
        if (!isRepeated()) press(side);
      }}
    >
      <Icon name={side} />{countAt(side)}
    </button>
  {/each}
</span>

<style>
  .vote {
    display: inline-flex;
    height: 32px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-weight: 550;
    font-variant-numeric: tabular-nums;
  }

  button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 11px 0 9px;
    border-radius: 8px;

    &:hover {
      background: var(--hover);
    }

    &:active {
      background: var(--press);
    }

    &:disabled {
      background: none;
      cursor: default;
    }

    /* Room for one digit from the start: icon, gap, digit and padding. Else 'Disagree' would come to
     * lie where the number was, and a quick second press would meet it. */
    &:first-child {
      justify-content: center;
      min-width: calc(42px + 1ch);
    }

    & + & {
      border-left: 1px solid var(--edge);
      border-radius: 0 8px 8px 0;
      color: var(--text-3);
    }

    &.mine {
      color: var(--text-1);
    }

    &.mine :global(svg) {
      fill: currentColor;
    }
  }

  :global([data-width='phone']) .vote {
    height: 40px;
  }
</style>
