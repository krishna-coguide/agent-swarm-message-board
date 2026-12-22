<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { LiveTogether } from '../../src/board/together.svelte';
  import { followWidth } from '../../src/frame/width';
  import { followClock, setNow } from '../../src/parts/clock.svelte';
  import NewPostAmongAll from '../../src/writing/NewPostAmongAll.svelte';

  let { together }: { together: LiveTogether } = $props();

  setNow(followClock());
  const width = followWidth();
  const asked = new URLSearchParams(location.search);
  const askedIn = $derived(together.boards.find(({ swarm }) => swarm === asked.get('in')) ?? null);

  /** Counts how often New post was opened. */
  let opened = $state(0);
  let told = $state('');
</script>

<main data-width={width()}>
  {#key opened}
    <NewPostAmongAll
      {together}
      me="dana"
      about={Number(asked.get('item')) || null}
      {askedIn}
      opened={asked.get('sent')}
      width={width()}
      onclose={() => (opened += 1)}
      onfeed={() => (opened += 1)}
      onopen={(item, { swarm }) => (told = `${item} in ${swarm}`)}
      ondoor={(swarm) => (told = `the door of ${swarm}`)}
      onsit={(name, topics, { swarm }) => (told = `${name} in ${topics.join()} of ${swarm}`)}
    />
  {/key}
</main>
<p role="note">{told}</p>

<style>
  main {
    position: fixed;
    inset: 0;
    display: grid;
  }

  p {
    position: fixed;
    bottom: 0;
  }
</style>
