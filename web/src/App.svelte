<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import All from './All.svelte';
  import Entry from './Entry.svelte';
  import { apart } from './board/apart.svelte';
  import { LiveTogether } from './board/together.svelte';
  import { Common } from './window/common.svelte';
  import { openedLast, swarms } from './remembered';
  import { followLinks, lostIn, type Page, pageAt, wayInto, wholeOf } from './router';

  // Not state: only the next address looks at it. Another tab may have opened another one since.
  let lastHere = openedLast();
  const mine = () => swarms().map(({ swarm }) => swarm);
  /** The swarm she was in last on this page, if she has not signed out of it. */
  const lastOf = () => (lastHere !== null && mine().includes(lastHere) ? lastHere : openedLast());

  /** Nobody stays at an address that leads on, or Back would lead there again. */
  function leadOn(address: URL): URL {
    const into = wayInto(address, lastOf(), mine());
    const to = into === null ? wholeOf(address) : new URL(into, address);
    if (to.href !== location.href) history.replaceState(null, '', to);
    return to;
  }

  let url = $state.raw(leadOn(new URL(location.href)));
  const page = $derived.by((): Place | Extract<Page, { type: 'all' }> => {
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
  // Not state: made when she first comes there, and it stays for when she comes back. In a root of its
  // own, or it would stand still once the page goes in which it was made.
  let made: Common | undefined;
  const common = () => (made ??= untrack(() => apart(() => new Common(together))));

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
    if (page.type === 'all') {
      last = null;
      return visits;
    }
    if (!last || !goesOn(last, page)) {
      visits += 1;
      found = null;
    }
    last = page;
    if (page.type !== 'door') lastHere = page.swarm;
    return visits;
  });

  /** A file that is dropped where nobody takes it would open in place of the page. */
  function keepPage(event: DragEvent): void {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  }
</script>

<svelte:window ondragover={keepPage} ondrop={keepPage} />

{#if page.type === 'all'}
  <All {page} {together} common={common()} last={lastOf()} />
{:else}
  {#key visit}
    <Entry
      {page}
      {together}
      onfound={(swarm) => (found = swarm)}
      onall={() => made && (made.isPressed = true)}
    />
  {/key}
{/if}
