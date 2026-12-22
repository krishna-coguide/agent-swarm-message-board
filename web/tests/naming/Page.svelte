<script lang="ts">
  import Head from '../../src/feeds/Head.svelte';
  import { followWidth } from '../../src/frame/width';
  import { followClock, setNow } from '../../src/parts/clock.svelte';
  import type { Follows } from '../../src/wire';
  import type { Opened } from './world.svelte';

  let { opened }: { opened: Opened } = $props();
  setNow(followClock());
  const width = followWidth();
  const { shaping } = $derived(opened);

  const nameOf = ({ topics, authors }: Follows) => [...topics, ...authors].join(' ');
</script>

<main data-width={width()}>
  <Head
    {shaping}
    back={{ href: '#', name: shaping.name && !shaping.isEnded ? shaping.name : 'Following' }}
    beside={opened.beside}
    onleave={() => (document.title = 'left')}
  />
  <!-- What belongs below it is made elsewhere. -->
  <div class="list">
    {#if shaping.choosing}
      {#each opened.names as part (nameOf(part))}
        <button
          type="button"
          onpointermove={() => shaping.point({ type: 'adds', part })}
          onclick={() => shaping.take(part)}
        >
          {nameOf(part)}
        </button>
      {/each}
    {:else}The list{/if}
  </div>
</main>

<style>
  main {
    width: 480px;
    min-height: 100%;
    background: var(--list);
  }

  .list {
    padding: 0 24px;
  }

  button {
    display: block;
    width: 100%;
    height: 44px;
    color: var(--text-1);
  }

  [data-width='middle'],
  [data-width='narrow'] {
    width: 344px;
  }

  [data-width='phone'] {
    width: auto;
  }
</style>
