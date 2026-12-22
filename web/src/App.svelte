<script lang="ts">
  import Entry from './Entry.svelte';
  import { LiveTogether } from './board/together.svelte';
  import { openedLast } from './remembered';
  import { followLinks, lostIn, type Page, pageAt, wholeOf } from './router';

  const opened = wholeOf(new URL(location.href));
  if (opened.href !== location.href) history.replaceState(null, '', opened);
  let url = $state.raw(opened);
  const page = $derived.by((): Place => {
    const page = pageAt(url);
    if (page.type !== 'unknown') return page;
    const swarm = openedLast();
    return swarm ? lostIn(swarm, page.lost) : { type: 'door', swarm: null };
  });

  $effect(() =>
    followLinks((next) => {
      url = next;
    }),
  );

  // For as long as the page is open, whichever swarm she looks at.
  const together = new LiveTogether();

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
    if (!last || !goesOn(last, page)) {
      visits += 1;
      found = null;
    }
    last = page;
    return visits;
  });

  /** A file that is dropped where nobody takes it would open in place of the page. */
  function keepPage(event: DragEvent): void {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  }
</script>

<svelte:window ondragover={keepPage} ondrop={keepPage} />

{#key visit}
  <Entry {page} {together} onfound={(swarm) => (found = swarm)} />
{/key}
