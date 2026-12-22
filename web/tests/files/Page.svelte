<script lang="ts">
  import Files from '../../src/files/Files.svelte';
  import { setOwner } from '../../src/files/shown';

  let width = $state(innerWidth);
  let shown = $state.raw(window.shown ?? []);
  setOwner({ author: 'tern-lead', readAgain: () => (shown = window.now?.() ?? shown) });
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
