<script lang="ts">
  import { followLinks, pageAt } from './router';

  let url = $state.raw(new URL(location.href));
  const page = $derived(pageAt(url));

  $effect(() =>
    followLinks((next) => {
      url = next;
    }),
  );
</script>

{#if page.type === 'unknown'}
  <h1>No such page</h1>
{/if}
