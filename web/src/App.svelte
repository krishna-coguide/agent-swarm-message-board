<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import All from './All.svelte';
  import Broken from './Broken.svelte';
  import Entry from './Entry.svelte';
  import { apart } from './board/apart.svelte';
  import { LiveTogether } from './board/together.svelte';
  import { Common } from './window/common.svelte';
  import { openedLast, swarms } from './remembered';
  import { followLinks, lostIn, newPostIn, type Page, pageAt, wayInto, wholeOf } from './router';
  import { Saving } from './unheard/saving.svelte';
  import { takeNext } from './writing/returning';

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
  const page = $derived.by((): Place | Among => {
    const page = pageAt(url);
    if (page.type !== 'unknown') return page;
    const swarm = openedLast();
    return swarm ? lostIn(swarm, page.lost) : { type: 'door', swarm: null };
  });

  /** A draft of hers was to come after the last one: its own swarm's New post opens in place of this. */
  function withNext(address: URL): URL {
    const page = pageAt(address);
    // That one she has opened herself.
    if (page.type !== 'newAmong' || page.sent !== null) return address;
    const next = takeNext(together);
    return next === null ? address : new URL(newPostIn(next, null), address);
  }

  /** After an error, and only at another address: at the same one it would fail again. */
  let tryAgain: (() => void) | undefined;
  let letGo = () => {};
  $effect(() => {
    letGo = followLinks((next, isPut) => {
      url = isPut ? next : leadOn(withNext(next));
      tryAgain?.();
      tryAgain = undefined;
    });
    return letGo;
  });

  // For as long as the page is open, whichever swarm she looks at.
  const together = new LiveTogether();
  const saving = new Saving(together);
  // Not state: made when she first comes there, and it stays for when she comes back. In a root of its
  // own, or it would stand still once the page goes in which it was made.
  let made: Common | undefined;
  const common = () => (made ??= untrack(() => apart(() => new Common(together))));

  type Among = Extract<Page, { type: 'all' | 'newAmong' | 'person' }>;
  type Place = Exclude<Extract<Page, { swarm: string | null }>, Among>;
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

  /** She looks at all swarms together, or writes there. */
  const isAmong = (page: Page): page is Among =>
    page.type === 'all' || page.type === 'newAmong' || page.type === 'person';

  const visit = $derived.by(() => {
    if (isAmong(page)) {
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

<!-- Without it an error while the page is drawn would leave it empty. The browser still hears of it. -->
<svelte:boundary
  onerror={(error, reset) => {
    tryAgain = reset;
    reportError(error);
  }}
>
  {#if isAmong(page)}
    <All {page} {together} common={common()} {saving} last={lastOf()} />
  {:else}
    {#key visit}
      <Entry {page} {together} onfound={(swarm) => (found = swarm)} {common} {saving} />
    {/key}
  {/if}
  {#snippet failed()}
    <!-- That all is kept is only said to somebody who is in. -->
    <Broken
      unkept={together.unkept ?? (mine().length ? null : undefined)}
      onleave={() => letGo()}
    />
  {/snippet}
</svelte:boundary>
