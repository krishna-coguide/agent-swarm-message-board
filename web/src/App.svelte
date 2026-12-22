<script lang="ts">
  import Entry from './Entry.svelte';
  import { followLinks, type Page, pageAt } from './router';

  let url = $state.raw(new URL(location.href));
  const page = $derived(pageAt(url));

  $effect(() =>
    followLinks((next) => {
      url = next;
    }),
  );

  type Place = Extract<Page, { swarm: string | null }>;
  // Not state: only the next address looks at it.
  let last: Place | null = null;
  /** The swarm that the key opened at the bare address. */
  let found: string | null = null;
  let visits = 0;

  /** Whoever is led on by the door stays in the same visit, or the door would be made anew. */
  function goesOn(from: Place, to: Place): boolean {
    if (to.type === 'door' && from.type !== 'door') return false;
    return to.swarm === from.swarm || (from.swarm === null && to.swarm === found);
  }

  const visit = $derived.by(() => {
    if (page.type === 'unknown' || page.type === 'topics') return visits;
    if (!last || !goesOn(last, page)) {
      visits += 1;
      found = null;
    }
    last = page;
    return visits;
  });
</script>

{#if page.type === 'unknown' || page.type === 'topics'}
  <h1>No such page</h1>
{:else}
  {#key visit}
    <Entry {page} onfound={(swarm) => (found = swarm)} />
  {/key}
{/if}
