<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import Frame from '../../src/frame/Frame.svelte';
  import { addressOf, followLinks, type Go, pageAt } from '../../src/router';
  import type { SigningOut } from '../../src/signOut';
  import { Choice } from '../../src/window/choice.svelte';
  import Window from '../../src/window/Window.svelte';
  import { findIn } from './finding';
  import { DATA, type ScriptedBoard } from './scripted.svelte';

  type Props = {
    board: ScriptedBoard;
    /** What the side has beside the first morning. */
    isMorning: boolean;
  };
  let { board, isMorning }: Props = $props();

  let url = $state.raw(new URL(location.href));
  const page = $derived(pageAt(url));
  const choice = untrack(() => new Choice(board));
  const hits = untrack(() => findIn(board, () => (page.type === 'window' ? page.view : null)));
  $effect(() => followLinks((next) => (url = next)));

  const go: Go = (view, history) => {
    navigation.navigate(addressOf(DATA.swarm, view), { history });
  };

  let swarms = $state([
    { name: 'platform', news: 0 },
    { name: 'support', news: 5 },
    { name: 'office', news: 1 },
  ]);

  // The line drops at the last one.
  const names = $derived(swarms.map(({ name }) => name));
  const signOut = $derived<SigningOut>({
    swarms: window.isAll ? names : ['platform'],
    isSeveral: swarms.length > 1,
    stake: () => ({
      stake: window.stake ?? 'nothing',
      hasFeed: window.hasFeed ?? false,
      changed: window.changedFeeds ?? [],
      files: window.lostFiles ?? [],
    }),
    out: async (swarm) => {
      if (swarm === 'office') return false;
      swarms = swarms.filter(({ name }) => name !== swarm);
      return true;
    },
  });
</script>

{#if page.type === 'window'}
  <Frame
    boards={[board]}
    at={board}
    view={page.view}
    {go}
    {swarms}
    jump={hits.jump}
    {signOut}
    renewing={{ ask: async () => 'no answer', drop: () => {} }}
    onnewpost={isMorning ? () => {} : undefined}
    invite={isMorning ? invite : undefined}
  >
    {#snippet children(room)}<Window
        {board}
        boards={[board]}
        among={[board]}
        {choice}
        view={page.view}
        file={page.file}
        {go}
        {room}
        {hits}
      />{/snippet}
  </Frame>
{/if}

{#snippet invite()}<p>Let others in</p>{/snippet}
