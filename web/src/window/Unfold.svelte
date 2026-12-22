<script lang="ts">
  import Icon from '../parts/Icon.svelte';

  let { onclick }: { onclick: () => void } = $props();
</script>

<button type="button" {onclick}>Read the rest<Icon name="unfold" /></button>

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
