<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { LiveTogether } from '../board/together.svelte';
  import type { Room } from '../frame/Frame.svelte';
  import { swarms } from '../remembered';
  import { addressAmong, addressOf, goTo, type Page, type View } from '../router';
  import { silentBoard } from '../silent';
  import { Choice } from '../window/choice.svelte';
  import Window from '../window/Window.svelte';
  import Somebody from './Somebody.svelte';

  type Props = {
    /** Another one is made anew with `{#key}`. */
    page: Extract<Page, { type: 'person' }>;
    together: LiveTogether;
    room: Room;
  };
  let { page, together, room }: Props = $props();
  const { swarm, name } = untrack(() => page);

  const board = $derived(together.boards.find((board) => board.swarm === swarm));
  const silent = untrack(() => {
    const me = swarms().find((who) => who.swarm === swarm)?.name ?? '';
    return silentBoard({ swarm, offlineSince: null, waitsForTab: false }, me);
  });
  const shown = $derived(board ?? silent);
  const silence = $derived(together.silent.find((one) => one.swarm === swarm)?.silence ?? null);
  const choice = $derived.by(() => {
    const [of, stood] = [shown, board?.stood];
    return untrack(() => new Choice(of, stood));
  });
  const view = $derived<View>({ source: { type: 'author', name }, words: '', item: page.item });

  // Inside the swarm it is said who else is called like it.
  const isNobody = $derived(shown.list({ type: 'author', name }, '').rows === 'gone');
  $effect(() => {
    if (isNobody) goTo(addressOf(swarm, view), 'replace');
  });
</script>

<!-- Somebody's page while she reads all her swarms together. -->
{#if board && page.item !== null}
  <Window
    {board}
    boards={together.boards}
    among={together.boards}
    {choice}
    {view}
    go={(next, history) => goTo(addressAmong(swarm, next), history)}
    {room}
    file={page.file}
  />
{:else}
  <Somebody board={shown} among={together.boards} {choice} {name} {room} {silence} />
{/if}
