<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { PlacedRow } from '../../src/board/board';
  import type { LiveTogether } from '../../src/board/together.svelte';
  import { Gathered, type Placed } from '../../src/window/gathered.svelte';

  let { together }: { together: LiveTogether } = $props();

  let open = $state.raw<Placed | null>(null);
  const gathered = untrack(() => new Gathered(together, () => open));
  $effect(() => gathered.follow());
  $effect(() => () => gathered.close());
  const feed = $derived(together.list({ type: 'swarm' }, ''));
  const groups = $derived(gathered.groups);
  const said = ({ board, row }: PlacedRow) => {
    const { kind, opening } = row.listed;
    return `${kind.type === 'post' ? kind.title : opening} in ${board.swarm}`;
  };

  function letIn(): void {
    feed.letIn();
    together.list({ type: 'inbox' }, '').letIn();
    gathered.again();
  }
</script>

<button onclick={letIn}>{feed.waiting} new</button>
{#snippet group(name: string, rows: readonly PlacedRow[])}
  <ul aria-label={name}>
    {#each rows as placed (`${placed.board.swarm} ${placed.row.listed.item}`)}
      <li>
        {said(placed)}
        <button
          onclick={() => {
            const { board, row } = placed;
            open = { board, item: row.listed.item };
            board.markRead(row.listed);
          }}
        >
          Read
        </button>
      </li>
    {/each}
  </ul>
{/snippet}
{#if groups}
  {@render group('For you', groups.calls)}
  {@render group('From each swarm', groups.each)}
  {#if groups.further}
    <button onclick={() => (gathered.isWhole = true)}>{groups.further} more</button>
  {/if}
  {@render group('Newest', groups.rest)}
{/if}
