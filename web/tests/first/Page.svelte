<script lang="ts">
  import type { Board } from '../../src/board/board';
  import First from '../../src/first/First.svelte';
  import { Morning } from '../../src/first/morning.svelte';
  import Frame from '../../src/frame/Frame.svelte';
  import Invite from '../../src/first/Invite.svelte';
  import type { View } from '../../src/router';

  let { board }: { board: Board } = $props();

  const morning = $derived(new Morning(board));
  const view: View = { source: { type: 'swarm' }, words: '', item: null };
</script>

<Frame
  {board}
  {view}
  go={() => {}}
  swarms={['platform']}
  signOut={async () => false}
  isBare={morning.stands === true}
>
  {#snippet invite()}<Invite swarm={board.swarm} />{/snippet}
  {#snippet children({ width })}
    {#if morning.stands}
      <First {board} {morning} isPhone={width === 'phone'} />
    {:else if morning.stands === false}
      <h1>The window</h1>
    {/if}
  {/snippet}
</Frame>
