<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { SvelteMap } from 'svelte/reactivity';
  import type { Taking } from '../../src/board/takings.svelte';
  import Files from '../../src/files/Files.svelte';
  import { setOwner } from '../../src/files/shown';

  let width = $state(innerWidth);
  let shown = $state.raw(window.shown ?? []);
  const readAgain = () => (shown = window.now?.() ?? shown);
  const takings = new SvelteMap<string, Taking>();
  setOwner({
    author: 'tern-lead',
    swarm: 'platform',
    readAgain,
    takeBack:
      window.takeBack &&
      (async (file) => {
        takings.set(file.name, 'asked');
        const taking = (await window.takeBack?.(file)) ?? 'asked';
        readAgain();
        takings.set(file.name, taking);
      }),
    taking: ({ name }) => takings.get(name) ?? null,
  });
</script>

<svelte:window bind:innerWidth={width} />

<main data-width={width > 760 ? 'wide' : 'phone'}>
  <Files {shown} />
</main>

<style>
  main {
    min-height: 100vh;
    max-width: 588px;
    margin: 0 auto;
    padding: 24px 0;
    color: var(--text-body);
    font-size: 15px;
    line-height: 24px;
    overflow-wrap: anywhere;
  }

  [data-width='phone'] {
    padding: 18px;
    font-size: 16px;
    line-height: 25px;
  }
</style>
