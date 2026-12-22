<script lang="ts">
  import { tick } from 'svelte';
  import type { Board } from '../../src/board/board';
  import First from '../../src/first/First.svelte';
  import { flyInto } from '../../src/first/flight';
  import { Morning } from '../../src/first/morning.svelte';
  import Frame from '../../src/frame/Frame.svelte';
  import Invite from '../../src/first/Invite.svelte';
  import type { Seat } from '../../src/first/seat';
  import type { View } from '../../src/router';
  import { Choice } from '../../src/window/choice.svelte';
  import Window from '../../src/window/Window.svelte';

  let { board, from }: { board: Board; from: Seat | null } = $props();

  // The door stands under the room until that says so, and then her seat there is gone too.
  let seat = $derived(from);

  const morning = $derived(new Morning(board));
  const choice = $derived(new Choice(board));
  let staying = $state.raw<{ post: number; names: string[] } | null>(null);
  let view = $state.raw<View>({ source: { type: 'swarm' }, words: '', item: null });
  const isRoom = $derived(morning.stands === true && view.item === null);

  // They sit there once. Whoever opens another post and comes back finds the window of every day.
  function go(next: View): void {
    view = next;
    staying = null;
  }

  function leave(post: number, names: string[]): void {
    void flyInto(async () => {
      morning.isSeen = false;
      staying = { post, names };
      // On the phone the room becomes the list.
      if (innerWidth > 760) view = { ...view, item: post };
      await tick();
    });
  }
</script>

{#if seat}<h1 class="door">The door</h1>{/if}
<Frame
  {board}
  {view}
  {go}
  swarms={[{ name: 'platform', news: 0 }]}
  signOut={{
    swarms: ['platform'],
    isSeveral: false,
    stake: () => 'nothing',
    out: async () => false,
  }}
  isBare={isRoom}
  invite={isRoom ? invite : undefined}
>
  {#snippet children(room)}
    {#if isRoom}
      <First
        {board}
        {morning}
        isPhone={room.width === 'phone'}
        from={seat}
        uncover={() => (seat = null)}
        {leave}
      />
    {:else if morning.stands === false || view.item !== null}
      <Window {board} {choice} {view} {go} {room} {staying} />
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
