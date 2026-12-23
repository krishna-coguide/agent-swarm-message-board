<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Together } from '../../src/board/board';
  import Frame from '../../src/frame/Frame.svelte';
  import { addressOf, followLinks, type Go, goTo, pageAt } from '../../src/router';
  import { Choice } from '../../src/window/choice.svelte';
  import Window from '../../src/window/Window.svelte';
  import NewPost from '../../src/writing/NewPost.svelte';
  import { findIn } from '../window/finding';
  import { DATA, type ScriptedBoard } from '../window/scripted.svelte';

  let { board }: { board: ScriptedBoard } = $props();
  // Nothing was begun without a swarm.
  const together = { takeOver: () => {} } as Together;

  let url = $state.raw(new URL(location.href));
  const page = $derived(pageAt(url));
  const choice = untrack(() => new Choice(board));
  const hits = untrack(() => findIn(board, () => (page.type === 'window' ? page.view : null)));
  $effect(() => followLinks((next) => (url = next)));

  const go: Go = (view, history) => goTo(addressOf(DATA.swarm, view), history);
  const feed = (item: number | null) => ({ source: { type: 'swarm' }, words: '', item }) as const;

  const SWARMS = [
    { name: 'platform', news: 0 },
    { name: 'support', news: 5 },
    { name: 'office', news: 1 },
  ];
</script>

<Frame
  boards={[board]}
  at={board}
  view={page.type === 'window' ? page.view : null}
  {go}
  swarms={SWARMS}
  renewing={{ ask: async () => 'no answer', drop: () => {} }}
  signOut={{
    swarms: ['platform'],
    isSeveral: true,
    stake: () => ({ stake: 'nothing', hasFeed: false, changed: [], files: [] }),
    out: async () => true,
  }}
  isBare={page.type === 'new'}
>
  {#snippet children(room)}
    {#if page.type === 'new'}
      <NewPost
        {board}
        {together}
        about={page.about}
        topic={page.topic}
        opened={page.sent}
        width={room.width}
        onclose={() => go(feed(page.about), 'push')}
        onfeed={() => go(feed(page.about), 'push')}
        onopen={(item) => go(feed(item), 'push')}
        onsit={(name, topics) => room.moving.sit(board, name, topics)}
      />
    {:else if page.type === 'window'}
      <Window
        {board}
        boards={[board]}
        among={[board]}
        {choice}
        view={page.view}
        {go}
        {room}
        {hits}
      />
    {/if}
  {/snippet}
</Frame>
