<script lang="ts">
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
  <Window
    {board}
    view={page.view}
    {go}
    swarms={['platform', 'support', 'office']}
    signOut={() => {}}
  />
{/if}
