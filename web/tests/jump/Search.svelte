<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { LiveTogether } from '../../src/board/together.svelte';
  import Find from '../../src/frame/Find.svelte';
  import type { Goal } from '../../src/jump/light';
  import { IN_WINDOW } from '../../src/jump/places';
  import Places from '../../src/jump/Places.svelte';
  import { Jump } from '../../src/jump/search.svelte';
  import { besideAll, followLinks, goTo } from '../../src/router';

  /** `open`: the swarm she is in. `hasPosts`: one is found, whatever she types. */
  type Props = { together: LiveTogether; open: string | null; hasPosts: boolean };
  let { together, open, hasPosts }: Props = $props();

  let url = $state.raw(new URL(location.href));
  $effect(() => followLinks((next) => (url = next)));
  const typed = $derived(url.searchParams.get('words') ?? '');
  /** After all that is under way. The clock may stand. */
  const inAMoment = (path: string) =>
    new Promise((done) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = done;
      port2.postMessage(path);
    });
  const path = $derived(url.pathname);
  let isShown = $state(false);

  const { boards } = $derived(together);
  const jump = untrack(
    () =>
      new Jump({
        together,
        open,
        at: () => boards.find(({ swarm }) => swarm === 'platform') ?? null,
        words: () => typed,
        address: () => url.pathname,
        isTopics: () => false,
        below: () => (hasPosts ? [{ kind: 'post', item: 7, swarm: 'platform' }] : []),
        hasPosts: () => true,
        hrefBelow: () => besideAll(typed, 'platform', 7),
        onenter: (address) => (document.title = address),
        get list() {
          return isShown ? { id: 'found', cut: IN_WINDOW } : undefined;
        },
      }),
  );

  function hear(words: string): void {
    goTo(besideAll(words), typed ? 'replace' : 'push');
  }
  const says = (goal: Goal) => ('name' in goal ? `${goal.name} in ${goal.swarm}` : goal.kind);
</script>

<!-- The caret stays in the field. -->
<button onmousedown={(event) => event.preventDefault()} onclick={() => (isShown = !isShown)}>
  Show
</button>
<!-- In the strip it is made anew with the page, and that may take a moment. -->
{#await innerWidth === 820 && inAMoment(path) then}
  <Find words={typed} {hear} {jump} isPhone={innerWidth < 500} />
{/await}
{#if jump.list && typed}
  <p role="status">{jump.lit ? says(jump.lit) : 'nothing'}</p>
  <Places
    {typed}
    places={jump.list.places}
    members={jump.list.members ?? []}
    swarm={open}
    about={() => ({})}
    hrefOf={(place) => jump.hrefOf(place)}
    optionOf={(goal) => jump.optionOf(goal)}
  />
  <!-- What is late stands at the very end. -->
  {#each jump.list.late as place (`${place.kind} ${place.swarm} ${place.name}`)}
    <a href={jump.hrefOf(place)} {...jump.optionOf(place)}>{place.name}</a>
  {/each}
{/if}
