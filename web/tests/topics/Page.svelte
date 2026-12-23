<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import Frame from '../../src/frame/Frame.svelte';
  import { addressOf, followLinks, type Go, goTo, pageAt } from '../../src/router';
  import AllTopics from '../../src/topics/AllTopics.svelte';
  import Below from '../../src/topics/Below.svelte';
  import { Topics } from '../../src/topics/made.svelte';
  import { Choice } from '../../src/window/choice.svelte';
  import Window from '../../src/window/Window.svelte';
  import { findIn } from '../window/finding';
  import type { ScriptedBoard } from '../window/scripted.svelte';

  let { board }: { board: ScriptedBoard } = $props();

  let url = $state.raw(new URL(location.href));
  const page = $derived(pageAt(url));
  $effect(() => followLinks((next) => (url = next)));

  const topics = untrack(() => new Topics(board));
  const choice = untrack(() => new Choice(board));
  const hits = untrack(() => findIn(board, () => (page.type === 'window' ? page.view : null)));
  const { typing } = topics;
  const go: Go = (view, history) => goTo(addressOf(board.swarm, view), history);
</script>

{#snippet below()}<Below {typing} isPhone={innerWidth < 761} within={null} />{/snippet}

<Frame
  boards={[board]}
  at={board}
  view={page.type === 'window' ? page.view : null}
  {go}
  swarms={[
    { name: 'platform', news: 0 },
    { name: 'support', news: 5 },
    { name: 'office', news: 1 },
  ]}
  renewing={{ ask: async () => 'no answer', drop: () => {} }}
  signOut={{
    swarms: ['platform'],
    isSeveral: true,
    stake: () => ({ stake: 'nothing', hasFeed: false, changed: [], files: [] }),
    out: async () => true,
  }}
  finding={page.type === 'topics'
    ? {
        words: typing.words,
        hear: (words) => typing.hear(words),
        press: (event) => typing.press(event),
        below,
      }
    : undefined}
>
  {#snippet children(room)}
    {#if page.type === 'topics'}
      <AllTopics {board} {room} {topics} swarms={[]} />
    {:else if page.type === 'window'}
      <Window {board} {choice} view={page.view} {go} {room} {hits} />
    {/if}
  {/snippet}
</Frame>
