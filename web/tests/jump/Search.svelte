<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { LiveTogether } from '../../src/board/together.svelte';
  import type { Goal } from '../../src/jump/light';
  import { members } from '../../src/jump/places';
  import { Jump } from '../../src/jump/search.svelte';
  import { besideAll, followLinks, goTo } from '../../src/router';

  /** `open`: the swarm she is in. */
  type Props = { together: LiveTogether; open: string | null };
  let { together, open }: Props = $props();

  let url = $state.raw(new URL(location.href));
  $effect(() => followLinks((next) => (url = next)));
  const typed = $derived(url.searchParams.get('words') ?? '');
  let isShown = $state(false);

  const stood = { lit: {} };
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
        below: () => [{ kind: 'post', item: 7, swarm: 'platform' }],
        hrefBelow: () => besideAll(typed, 'platform', 7),
        stood: () => stood,
      }),
  );

  function hear(words: string): void {
    jump.heard();
    goTo(besideAll(words), typed ? 'replace' : 'push');
  }
  const rows = $derived.by((): Goal[] => {
    const { older, other, names } = jump.answers;
    const found = jump.light.found ?? [];
    return [...found, ...older, ...(other ? [other] : []), ...members(typed, names, found, found)];
  });
  const says = (goal: Goal) => ('name' in goal ? `${goal.name} in ${goal.swarm}` : goal.kind);
</script>

<button onclick={() => (isShown = !isShown)}>Show</button>
<search>
  <form
    onsubmit={(event) => {
      event.preventDefault();
      jump.enter();
    }}
  >
    <input
      aria-label="Search"
      bind:value={() => typed, hear}
      onkeydown={(event) => jump.press(event, rows)}
      onfocus={() => (jump.isInField = true)}
      onblur={() => (jump.isInField = false)}
    />
  </form>
</search>
<!-- As in the page: nobody looks while there are no words. -->
{#if isShown && typed}
  <p role="status">
    {jump.lit ? says(jump.lit) : 'nothing'}{jump.light.isWaiting ? ', waits' : ''}
  </p>
{/if}
