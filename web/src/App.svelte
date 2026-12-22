<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Entry from './Entry.svelte';
  import { LiveTogether } from './board/together.svelte';
  import { openedLast } from './remembered';
  import { followLinks, lostIn, type Page, pageAt, wayInto, wholeOf } from './router';

  /** Nobody stays at an address without a swarm, or Back would lead there again. */
  function leadOn(address: URL): URL {
    const into = wayInto(address, openedLast());
    const to = into === null ? wholeOf(address) : new URL(into, address);
    if (to.href !== location.href) history.replaceState(null, '', to);
    return to;
  }

  let url = $state.raw(leadOn(new URL(location.href)));
  const page = $derived.by((): Place => {
    const page = pageAt(url);
    if (page.type !== 'unknown') return page;
    const swarm = openedLast();
    return swarm ? lostIn(swarm, page.lost) : { type: 'door', swarm: null };
  });

  $effect(() =>
    followLinks((next) => {
      url = leadOn(next);
    }),
  );

  // For as long as the page is open, whichever swarm she looks at.
  const together = new LiveTogether();

  type Place = Extract<Page, { swarm: string | null }>;
  // Not state: only the next address looks at it.
  let last: Place | null = null;
  /** The swarm that the key opened at `/enter`. */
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
