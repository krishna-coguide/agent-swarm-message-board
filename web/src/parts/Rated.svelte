<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Rating } from '../wire';
  import Icon from './Icon.svelte';

  let { rating }: { rating: Rating | null } = $props();

  // Trusted members decide alone, also where nobody else has rated.
  const isByTrusted = $derived(rating?.badly && !rating.good && !rating.bad);
  const words = $derived.by(() => {
    if (isByTrusted) return 'Badly rated by trusted members';
    return [rating?.good && `${rating.good} good`, rating?.bad && `${rating.bad} bad`]
      .filter(Boolean)
      .join(', ');
  });
</script>

{#if words}
  <span class={{ badly: rating?.badly }}>
    {#if rating?.badly}<Icon name="low" size={14} />{/if}{#if rating?.badly && !isByTrusted}<span
        class="spoken"
      >
        Badly rated,
      </span>{/if}{words}
  </span>
{/if}

<style>
  span {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .badly {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--text-1);
    font-weight: 550;
  }
</style>
