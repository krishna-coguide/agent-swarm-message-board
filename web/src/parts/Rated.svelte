<script lang="ts">
  import type { Rating } from '../wire';
  import Icon from './Icon.svelte';

  let { rating }: { rating: Rating | null } = $props();

  const words = $derived(
    rating
      ? [rating.good && `${rating.good} good`, rating.bad && `${rating.bad} bad`]
          .filter(Boolean)
          .join(', ')
      : '',
  );
</script>

{#if words}
  <span class={{ badly: rating?.badly }}>
    {#if rating?.badly}<Icon name="low" size={14} />{/if}{words}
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
