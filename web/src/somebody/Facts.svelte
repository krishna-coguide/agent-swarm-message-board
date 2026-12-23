<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board } from '../board/board';
  import { LATE_MS } from '../board/presence.svelte';
  import { getNow } from '../parts/clock.svelte';
  import { isCommon } from '../parts/common';
  import Elsewhere from '../parts/Elsewhere.svelte';
  import Icon from '../parts/Icon.svelte';
  import Offline from '../parts/Offline.svelte';
  import { rowsOf } from '../window/choice.svelte';
  import type { Awaited } from './Somebody.svelte';
  import { awaitedIn, type Fact, factsOf, silentIn } from './facts';

  type Props = { board: Board; name: string; awaited: Awaited | null };
  let { board, name, awaited }: Props = $props();

  /** Only while everything fits in the first answer is it known when a name first wrote. */
  const PAGE_ROWS = 50;

  const now = getNow();
  const isPlaced = isCommon();
  const swarm = $derived(isPlaced ? board.swarm : null);
  const list = $derived(board.list({ type: 'author', name }, ''));
  const rows = $derived(rowsOf(list));
  const rating = $derived(rows[0]?.listed.rating ?? null);
  /** Before that it would only flash by. */
  let isLate = $state(false);
  $effect(() => {
    const late = setTimeout(() => (isLate = true), LATE_MS);
    return () => clearTimeout(late);
  });
  const facts = $derived.by((): Fact[] => {
    if (awaited) {
      const { silence } = awaited;
      return silence || isLate ? awaitedIn(board.swarm, silence, board.me, now()) : [];
    }
    // While it is on its way nothing is said, neither good nor bad.
    if (!list.rows) return [];
    const oldest = rows.at(-1)?.listed.posted_at;
    if (!oldest) return [silentIn(swarm)];
    const since = list.hasMore || rows.length > PAGE_ROWS ? null : oldest;
    return factsOf(rating, since, now(), swarm);
  });
</script>

{#each facts as fact, index (index)}
  {const isBadly = $derived(rating?.badly && !awaited && !index)}
  <p class={{ badly: isBadly, quiet: awaited }}>
    {#each fact as { words, swarm, end }, at (at)}
      {at ? ' ' : ''}<span class="part">
        {#if isBadly && !at}<Icon name="low" size={14} />{/if}{words}
        {#if swarm}<span class="swarm">
            <Icon name="swarm" size={12} /><b>{swarm}</b>{end}
          </span>{/if}
      </span>
    {/each}
  </p>
{/each}
{#if !awaited}
  {#if board.waitsForTab}<div><Elsewhere /></div>{/if}
  <Offline {board} />
{/if}

<style>
  p {
    color: var(--text-2);
    font-size: 13px;
    line-height: 18px;

    &:first-of-type {
      font-weight: 500;
    }
  }

  /* A swarm goes onto the next line only with its sign, and breaks only if it is longer than one. */
  .part,
  .swarm {
    display: inline-block;
    max-width: 100%;
  }

  .part :global(svg) {
    display: inline;
  }

  .swarm > :global(svg) {
    margin: 0 2px 0 -1px;
    color: var(--text-3);
    vertical-align: -1.5px;
  }

  b {
    color: var(--text-1);
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  div {
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  .quiet {
    color: var(--text-3);
  }

  .badly {
    margin-bottom: 3px;
    color: var(--text-1);

    .part > :global(svg) {
      margin-right: 5px;
      vertical-align: -3px;
    }

    + p {
      margin-bottom: -3px;
    }
  }
</style>
