<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { LiveTogether } from '../board/together.svelte';
  import type { Room } from '../frame/Frame.svelte';
  import { isTyping } from '../parts/keys';
  import { addressOf, besideAll, goTo, newPostAmong } from '../router';
  import { wayBack } from '../somebody/way';
  import NewPostAmongAll from './NewPostAmongAll.svelte';

  type Props = {
    together: LiveTogether;
    /** Her name until a swarm is chosen, and nothing about where this goes. */
    me: string;
    room: Room;
    open: { swarm: string; item: number } | null;
    sent: string | null;
  };
  let { together, me, room, open, sent }: Props = $props();

  const askedIn = $derived(together.boards.find(({ swarm }) => swarm === open?.swarm) ?? null);
  const toFeed = () => goTo(besideAll(''), 'push');

  function press(event: KeyboardEvent): void {
    if (room.isBehind || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key !== 'c' || isTyping(event)) return;
    event.preventDefault();
    goTo(newPostAmong(open), 'push');
  }
</script>

<svelte:window onkeydown={press} />

<NewPostAmongAll
  {together}
  {me}
  about={open?.item ?? null}
  {askedIn}
  opened={sent}
  width={room.width}
  onclose={() => wayBack(null).go()}
  onfeed={toFeed}
  onopen={(item, { swarm }) => goTo(besideAll('', swarm, item), 'push')}
  ondoor={(swarm) =>
    goTo(addressOf(swarm, { source: { type: 'swarm' }, words: '', item: null }), 'push')}
  onsit={(name, topics, board) => room.moving.sit(board, name, topics)}
/>
