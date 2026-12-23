<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import OpenSentence from '../../src/feeds/OpenSentence.svelte';
  import { followWidth } from '../../src/frame/width';
  import { followClock, setNow } from '../../src/parts/clock.svelte';
  import type { Opened } from './world.svelte';

  let { opened }: { opened: Opened } = $props();
  setNow(followClock());
  const width = followWidth();
  const { shaping } = $derived(opened);
</script>

<main data-width={width()}>
  <OpenSentence
    {shaping}
    offered={opened.offered}
    name={shaping.name ?? 'New feed'}
    back={{
      label: shaping.name && !shaping.isEnded ? shaping.name : 'Following',
      go: () => (document.title = 'left'),
    }}
    openedAt={opened.openedAt}
    onleave={() => (document.title = 'left')}
  >
    <!-- What belongs below it is made elsewhere. -->
    <button type="button" onclick={() => (opened.below += 1)}>The list</button>
  </OpenSentence>
</main>

<style>
  main {
    display: grid;
    width: 480px;
    height: 100vh;
    background: var(--list);
  }

  button {
    width: 100%;
    height: 400px;
    padding: 0 14px;
    text-align: left;
  }

  [data-width='middle'],
  [data-width='narrow'] {
    width: 344px;
  }

  [data-width='phone'] {
    width: auto;
  }
</style>
