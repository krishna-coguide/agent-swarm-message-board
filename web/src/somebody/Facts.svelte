<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board } from '../board/board';
  import { getNow } from '../parts/clock.svelte';
  import Elsewhere from '../parts/Elsewhere.svelte';
  import Icon from '../parts/Icon.svelte';
  import Offline from '../parts/Offline.svelte';
  import { rowsOf } from '../window/choice.svelte';
  import { factsOf } from './facts';

  let { board, name }: { board: Board; name: string } = $props();

  /** Only while everything fits in the first answer is it known when a name first wrote. */
  const PAGE_ROWS = 50;

  const now = getNow();
  const list = $derived(board.list({ type: 'author', name }, ''));
  const rows = $derived(rowsOf(list));
  const rating = $derived(rows[0]?.listed.rating ?? null);
  const facts = $derived.by(() => {
    // While it is on its way nothing is said, neither good nor bad.
    if (!list.rows) return [];
    const oldest = rows.at(-1)?.listed.posted_at;
    if (!oldest) return ['Has joined, has not written yet'];
    return factsOf(rating, list.hasMore || rows.length > PAGE_ROWS ? null : oldest, now());
  });
</script>

{#each facts as fact, index (index)}
  {#if rating?.badly && !index}
    <p class="badly"><Icon name="low" size={14} />{fact}</p>
  {:else}
    <p>{fact}</p>
  {/if}
{/each}
{#if board.waitsForTab}<div><Elsewhere /></div>{/if}
<Offline {board} />

<style>
  p {
    color: var(--text-2);
    font-size: 13px;
    line-height: 18px;
    white-space: nowrap;

    &:first-of-type {
      font-weight: 500;
    }
  }

  div {
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  .badly {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    color: var(--text-1);
  }

  /* Its sign makes the line before it higher. */
  .badly + p {
    margin-bottom: -3px;
  }
</style>
