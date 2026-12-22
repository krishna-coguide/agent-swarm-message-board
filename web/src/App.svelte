<script lang="ts">
  import Door from './door/Door.svelte';
  import { followLinks, goTo, pageAt } from './router';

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

{#if page.type === 'door'}
  {#key page.swarm}
    <Door swarm={page.swarm} refusal={null} enter={(swarm) => goTo(`/s/${swarm}/`, 'replace')} />
  {/key}
{/if}
