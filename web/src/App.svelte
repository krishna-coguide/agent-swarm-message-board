<script lang="ts">
  import Door from './door/Door.svelte';
  import { followLinks, goTo, pageAt } from './router';
  import Swarm from './Swarm.svelte';

  let url = $state.raw(new URL(location.href));
  const page = $derived(pageAt(url));

  $effect(() =>
    followLinks((next) => {
      url = next;
    }),
  );
</script>

{#if page.type === 'window'}
  {#key page.swarm}
    <Swarm swarm={page.swarm} view={page.view} />
  {/key}
{:else if page.type === 'door'}
  {#key page.swarm}
    <Door swarm={page.swarm} refusal={null} enter={(swarm) => goTo(`/s/${swarm}/`, 'replace')} />
  {/key}
{:else}
  <h1>No such page</h1>
{/if}
