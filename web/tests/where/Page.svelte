<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { LiveTogether } from '../../src/board/together.svelte';
  import { followWidth } from '../../src/frame/width';
  import { followClock, setNow } from '../../src/parts/clock.svelte';
  import NewPost from '../../src/writing/NewPost.svelte';
  import NewPostAmongAll from '../../src/writing/NewPostAmongAll.svelte';
  import { takeNext } from '../../src/writing/returning';

  let { together }: { together: LiveTogether } = $props();

  setNow(followClock());
  const width = followWidth();
  const asked = new URLSearchParams(location.search);
  const askedIn = $derived(together.boards.find(({ swarm }) => swarm === asked.get('in')) ?? null);

  /** Counts how often New post was opened. */
  let opened = $state(0);
  let next = $state<string | null>(null);
  const own = $derived(together.boards.find(({ swarm }) => swarm === next) ?? null);
  function openAgain(): void {
    next = takeNext(together);
    opened += 1;
  }
  let told = $state('');
</script>

<main data-width={width()}>
  {#key opened}
    {#if own}
      <NewPost
        board={own}
        {together}
        about={null}
        topic={null}
        width={width()}
        onclose={openAgain}
        onfeed={openAgain}
        onopen={() => {}}
        onsit={() => {}}
      />
    {:else}
      <NewPostAmongAll
        {together}
        me="dana"
        about={Number(asked.get('item')) || null}
        {askedIn}
        opened={asked.get('sent')}
        width={width()}
        onclose={openAgain}
        onfeed={openAgain}
        onopen={(item, { swarm }) => (told = `${item} in ${swarm}`)}
        ondoor={(swarm) => (told = `the door of ${swarm}`)}
        onsit={(name, topics, { swarm }) => (told = `${name} in ${topics.join()} of ${swarm}`)}
      />
    {/if}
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
