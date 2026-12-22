<script lang="ts">
  import Frame from '../../src/frame/Frame.svelte';
  import { addressOf, followLinks, type Go, pageAt } from '../../src/router';
  import Window from '../../src/window/Window.svelte';
  import { DATA, type ScriptedBoard } from './scripted.svelte';

  let { board }: { board: ScriptedBoard } = $props();

  let url = $state.raw(new URL(location.href));
  const page = $derived(pageAt(url));
  $effect(() => followLinks((next) => (url = next)));

  const go: Go = (view, history) => {
    navigation.navigate(addressOf(DATA.swarm, view), { history });
  };
</script>

{#if page.type === 'window'}
  <Frame
    {board}
    view={page.view}
    {go}
    swarms={['platform', 'support', 'office']}
    signOut={() => {}}
  >
    {#snippet children(room)}<Window {board} view={page.view} {go} {...room} />{/snippet}
  </Frame>
{/if}
