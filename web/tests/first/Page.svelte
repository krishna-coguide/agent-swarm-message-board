<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { tick, untrack } from 'svelte';
  import First from '../../src/first/First.svelte';
  import { flyInto } from '../../src/first/flight';
  import { Morning } from '../../src/first/morning.svelte';
  import Frame from '../../src/frame/Frame.svelte';
  import type { Moving } from '../../src/frame/moving.svelte';
  import Invite from '../../src/first/Invite.svelte';
  import type { Seat } from '../../src/first/seat';
  import type { View } from '../../src/router';
  import type { Topic } from '../../src/wire';
  import { Choice } from '../../src/window/choice.svelte';
  import Window from '../../src/window/Window.svelte';
  import { findIn } from '../window/finding';
  import type { ScriptedBoard } from '../window/scripted.svelte';

  let { board, from }: { board: ScriptedBoard; from: Seat | null } = $props();

  // The door stands under the room until that says so, and then her seat there is gone too.
  let seat = $derived(from);

  const morning = $derived(new Morning(board));
  const choice = $derived(new Choice(board));
  let view = $state.raw<View>({ source: { type: 'swarm' }, words: '', item: null });
  const hits = untrack(() => findIn(board, () => view));
  // As in the application the window does not come before it knows what stands first in its list.
  $effect(() => void choice.leads);
  const isRoom = $derived(morning.stands === true && view.item === null);

  // The server knows a topic from its first post on.
  $effect(() => {
    const said = board.items.toSorted((a, b) => b.item - a.item);
    const names = [...new Set(said.flatMap(({ topics }) => topics))];
    const topics = names.map((name): Topic => {
      const inIt = said.filter((item) => item.topics.includes(name));
      const recent_authors = [...new Set(inIt.map(({ author }) => author))];
      return {
        name,
        posts: inIt.filter(({ kind }) => kind.type === 'post').length,
        last_item: inIt[0]?.item ?? 0,
        last: inIt[0]?.posted_at ?? 0,
        hours: [{ items: inIt.length, authors: recent_authors.length }],
        recent_authors,
      };
    });
    board.data.topics = topics;
    board.topics = { type: 'topics', topics, total: topics.length };
  });

  function go(next: View): void {
    view = next;
  }

  function leave(post: number, moving: Moving): void {
    void flyInto(post, async () => {
      morning.isSeen = false;
      moving.showPrepared();
      // On the phone the room becomes the list.
      if (innerWidth > 760) view = { ...view, item: post };
      await tick();
    });
  }
</script>

{#if seat}<h1 class="door">The door</h1>{/if}
<Frame
  boards={[board]}
  at={board}
  {view}
  {go}
  swarms={[{ name: 'platform', news: 0 }]}
  renewing={{ ask: async () => 'no answer', drop: () => {} }}
  signOut={{
    swarms: ['platform'],
    isSeveral: false,
    stake: () => ({ stake: 'nothing', hasFeed: false, changed: [], files: [] }),
    out: async () => false,
  }}
  isBare={isRoom}
  invite={isRoom ? invite : undefined}
  onnewpost={isRoom && morning.said.length ? () => {} : undefined}
>
  {#snippet children(room)}
    {#if isRoom}
      <First
        {board}
        {morning}
        isPhone={room.width === 'phone'}
        covered={room.covered}
        from={seat}
        uncover={() => (seat = null)}
        leave={(post) => leave(post, room.moving)}
        onending={() => void room.moving.prepare()}
        onsit={(name, topics) => room.moving.sit(board, name, topics)}
      />
    {:else if morning.stands === false || view.item !== null}
      <Window {board} boards={[board]} among={[board]} {choice} {view} {go} {room} {hits} />
    {/if}
  {/snippet}
</Frame>

{#snippet invite()}<Invite swarm={board.swarm} />{/snippet}

<style>
  .door {
    position: fixed;
    inset: 8px 8px 8px 488px;
    z-index: -1;
    background: var(--sheet);
  }
</style>
