<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../parts/Icon.svelte';

  /** `children`: other words, for something else that opens. */
  let { onclick, children }: { onclick: () => void; children?: Snippet } = $props();
</script>

<button type="button" {onclick}>
  {#if children}{@render children()}{:else}Read the rest<Icon name="unfold" />{/if}
</button>

<style>
  button {
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--text-1);
    font-size: 14px;
    font-weight: 550;
    line-height: 20px;

    &:hover {
      color: var(--text-2);
    }
  }

  :global([data-width='phone']) button {
    min-height: 40px;
  }
</style>
