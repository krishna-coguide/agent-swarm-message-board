<script lang="ts">
  import type { Board } from '../../src/board/board';
  import First from '../../src/first/First.svelte';
  import { Morning } from '../../src/first/morning.svelte';
  import Frame from '../../src/frame/Frame.svelte';
  import Invite from '../../src/first/Invite.svelte';
  import type { Seat } from '../../src/first/seat';
  import type { View } from '../../src/router';

  let { board, from }: { board: Board; from: Seat | null } = $props();

  // The door stands under the room until that says so, and then her seat there is gone too.
  let seat = $derived(from);

  const morning = $derived(new Morning(board));
  const view: View = { source: { type: 'swarm' }, words: '', item: null };
</script>

{#if seat}<h1 class="door">The door</h1>{/if}
<Frame
  {board}
  {view}
  go={() => {}}
  swarms={[{ name: 'platform', news: 0 }]}
  signOut={async () => false}
  isBare={morning.stands === true}
>
  {#snippet invite()}<Invite swarm={board.swarm} />{/snippet}
  {#snippet children({ width })}
    {#if morning.stands}
      <First
        {board}
        {morning}
        isPhone={width === 'phone'}
        from={seat}
        uncover={() => (seat = null)}
      />
    {:else if morning.stands === false}
      <h1>The window</h1>
    {/if}
  {/snippet}
</Frame>

<style>
  .door {
    position: fixed;
    inset: 8px 8px 8px 488px;
    z-index: -1;
    background: var(--sheet);
  }
</style>
