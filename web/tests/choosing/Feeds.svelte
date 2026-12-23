<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import Nineteen from '../../src/feeds/Nineteen.svelte';
  import { NOTHING } from '../../src/feeds/parts';
  import type { Hand, Pressed } from '../../src/feeds/smallLine';
  import { setNow } from '../../src/parts/clock.svelte';
  import type { Follows } from '../../src/wire';
  import { feeds, NOW } from './swarm';

  /** `holds`: a press has its answer only once the tests say so. */
  type Props = { holds: boolean; pointed: string | null; gone: string | null };
  let { holds, pointed, gone }: Props = $props();
  setNow(() => NOW);

  const ended = new SvelteMap<string, Follows>(
    untrack(() => (gone === null ? [] : [[gone, NOTHING]])),
  );
  let hand = $state.raw<Hand | null>(null);
  let running = $state.raw<Pressed | null>(null);
  const said = $state<string[]>([]);

  const shown = $derived<Hand | null>(
    hand ?? (pointed === null ? null : { type: 'ends', name: pointed }),
  );

  function press(type: Pressed['type'], name: string): void {
    said.push(`${type} ${name}`);
    running = { type, name };
    const answer = () => {
      running = hand = null;
      if (type === 'ends') ended.set(name, NOTHING);
      else ended.delete(name);
    };
    if (holds) window.answerPress = answer;
    else answer();
  }
</script>

<div class="rows">
  <Nineteen
    {feeds}
    {ended}
    hand={shown}
    {running}
    isResting={running !== null}
    onpoint={(name) => (hand = name === null ? null : { type: 'ends', name })}
    onend={(name) => press('ends', name)}
    onbringback={(name) => press('bringsBack', name)}
  />
</div>
<output>{said.join(', ')}</output>
<output>{shown?.type === 'ends' ? `${shown.name} ends` : ''}</output>

<style>
  /* As in the window. */
  .rows {
    overflow: auto;
    height: 640px;
    padding-left: 10px;
    background: var(--list);
    scrollbar-width: none;
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) .rows {
    padding-left: 8px;
  }

  :global([data-width='phone']) .rows {
    padding-left: 0;
  }
</style>
