<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import Frame from '../../src/frame/Frame.svelte';
  import { setCommon } from '../../src/parts/common';
  import { addressOf, followLinks, type Go, pageAt } from '../../src/router';
  import Somebody from '../../src/somebody/Somebody.svelte';
  import { Choice } from '../../src/window/choice.svelte';
  import Nobody from '../../src/window/Nobody.svelte';
  import Window from '../../src/window/Window.svelte';
  import { findIn } from '../window/finding';
  import type { ScriptedBoard } from '../window/scripted.svelte';

  let { board, isCommon }: { board: ScriptedBoard; isCommon: boolean } = $props();
  if (untrack(() => isCommon)) setCommon();

  let url = $state.raw(new URL(location.href));
  const page = $derived(pageAt(url));
  const view = $derived(page.type === 'window' ? page.view : null);
  const nobody = $derived.by(() => {
    if (view?.source.type !== 'author' || view.words) return null;
    return board.list(view.source, '').rows === 'gone' ? view.source.name : null;
  });
  const choice = untrack(() => new Choice(board));
  const hits = untrack(() => findIn(board, () => view));
  $effect(() => followLinks((next) => (url = next)));

  const go: Go = (view, history) => {
    navigation.navigate(addressOf(board.swarm, view), { history });
  };

  const SWARMS = [
    { name: 'platform', news: 0 },
    { name: 'support', news: 5 },
    { name: 'office', news: 1 },
  ];
</script>

{#if view}
  <Frame
    boards={[board]}
    at={board}
    {view}
    {go}
    swarms={SWARMS}
    renewing={{ ask: async () => 'no answer', drop: () => {} }}
    signOut={{
      swarms: ['platform'],
      isSeveral: true,
      stake: () => ({ stake: 'nothing', hasFeed: false, changed: [], files: [] }),
      out: async () => false,
    }}
  >
    {#snippet children(room)}
      {#if nobody !== null}
        {#key nobody}<Nobody
            {board}
            boards={[board]}
            among={[board]}
            {choice}
            name={nobody}
            {go}
            {room}
            {hits}
          />{/key}
      {:else if view.source.type === 'author' && !view.words && view.item === null}
        {#key view.source.name}
          <Somebody {board} among={[board]} {choice} name={view.source.name} {room} />
        {/key}
      {:else}
        <Window {board} boards={[board]} among={[board]} {choice} {view} {go} {room} {hits} />
      {/if}
    {/snippet}
  </Frame>
{/if}
