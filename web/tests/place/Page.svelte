<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import EndLine from '../../src/feeds/EndLine.svelte';
  import PlaceHead from '../../src/feeds/PlaceHead.svelte';
  import { setNow } from '../../src/parts/clock.svelte';
  import Fresh from '../../src/window/Fresh.svelte';
  import type { Place } from './place.svelte';
  import { NOW } from './since';

  let { place }: { place: Place } = $props();
  setNow(() => NOW / 1000);
  let isFreshBelow = $state(false);
</script>

{#snippet fresh()}
  {#if place.fresh > 0}
    <Fresh waiting={place.fresh} letIn={() => place.pressed.push('fresh')} isShort={false} />
  {/if}
{/snippet}

<section>
  <PlaceHead
    name={place.name}
    follows={place.follows}
    isLarge={place.name === 'Following'}
    back={{ href: '#', name: 'dana' }}
    swarm="platform"
    about={null}
    {fresh}
    bind:isFreshBelow
    stands={place.stands}
    onopen={(at) => place.pressed.push(at)}
    onbringback={() => place.bringBack()}
  />
  <div class="rows">
    {#if isFreshBelow}<div class="strip">{@render fresh()}</div>{/if}
    {#each { length: place.hasNew ? 3 : 0 }, at (at)}<div class="row"></div>{/each}
    <EndLine
      since={place.since}
      hasNew={place.hasNew}
      hasEarlier={place.hasEarlier}
      isRefused={place.isRefused}
      isEnded={place.stands.type === 'ended'}
      onearlier={() => place.showEarlier()}
    />
  </div>
</section>
<output>{place.pressed.join(', ')}</output>

<style>
  /* As in the window. */
  section {
    display: flex;
    flex-direction: column;
    height: 640px;
    background: var(--list);
  }

  .rows {
    flex: 1;
    overflow: auto;
    padding: 0 0 24px 10px;
    scrollbar-width: none;
  }

  .row {
    height: 65px;
    border-radius: 11px;
    box-shadow: inset 0 0 0 1px var(--edge);
  }

  .strip {
    display: flex;
    justify-content: flex-end;
    padding-right: 18px;
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) .rows {
    padding-left: 8px;
  }

  :global([data-width='phone']) .rows {
    padding: 0 0 12px;
  }
</style>
