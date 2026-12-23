<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import Icon from '../parts/Icon.svelte';
  import { widthOf } from '../parts/typeface';
  import type { WayBack } from './way';

  type Props = {
    way: WayBack;
    name: string;
    /** Where that has to be said. */
    swarm: string | null;
    isBadly: boolean;
    /** The name on the page itself is out of sight, and the sentences do not say whose they are. */
    isNamed: boolean;
    /** Up to the top of the page. */
    onup: () => void;
  };
  let { way, name, swarm, isBadly, isNamed, onup }: Props = $props();

  let wide = $state(0);
  /** All that stands beside the words: 10 + 20 + 4 + 18 at the way back, 24 + 8 + 18 at him, and
   * 8 + 12 + 5 at the swarm. */
  const BESIDE_PX = 127;
  const GAP_PX = 8;
  /** Before the place she came from gives way, the swarm goes below the name. */
  const isBelow = $derived.by(() => {
    if (!swarm || !isNamed) return false;
    const words = [widthOf(way.label, 15, 500), widthOf(name, 15, 600), widthOf(swarm, 13, 400)];
    if (way.swarm) words.push(GAP_PX, widthOf(way.swarm, 13, 400));
    return words.reduce((sum, width) => sum + Math.ceil(width), BESIDE_PX) > wide;
  });
</script>

<div bind:clientWidth={wide}>
  <button
    type="button"
    class="back"
    data-leads
    aria-label={way.swarm ? `${way.label} in ${way.swarm}` : undefined}
    onclick={way.go}
  >
    <Icon name="back" size={20} />
    {#if way.swarm}
      <span class="placed"><span>{way.label}</span><small>{way.swarm}</small></span>
    {:else}<span>{way.label}</span>{/if}
  </button>
  {#if isNamed}
    <button
      type="button"
      class="up"
      aria-label="{name}{swarm ? ` in ${swarm}` : ''}, to the top"
      onclick={onup}
    >
      <Bird {name} size={24} grey={isBadly} />
      {#if swarm}
        <span class={{ placed: true, below: isBelow }}>
          <span>{name}</span><small><Icon name="swarm" size={12} />{swarm}</small>
        </span>
      {:else}<span>{name}</span>{/if}
    </button>
  {/if}
</div>

<style>
  div {
    position: sticky;
    z-index: 2;
    top: 0;
    display: flex;
    justify-content: space-between;
    height: 48px;
    background: var(--list);
    font-size: 15px;
  }

  button {
    display: flex;
    align-items: center;
    height: 48px;
  }

  /* Where it has no room beside his name, the place goes as a whole, into a line out of sight. */
  .back {
    flex: 0 9999 auto;
    flex-wrap: wrap;
    gap: 0 4px;
    overflow: hidden;
    min-width: 48px;
    padding: 0 18px 0 10px;
    color: var(--text-2);
    font-weight: 500;

    > :global(*) {
      height: 48px;
      line-height: 48px;
    }
  }

  .up {
    gap: 8px;
    min-width: 0;
    padding-right: 18px;
    color: var(--text-1);
    font-weight: 600;
  }

  .placed {
    display: flex;
    gap: 8px;
    align-items: baseline;
  }

  .below {
    flex-direction: column;
    gap: 0;
    align-items: flex-start;
    line-height: 19px;

    > small {
      line-height: 16px;
    }
  }

  small {
    display: flex;
    flex: none;
    gap: 5px;
    align-items: baseline;
    color: var(--text-3);
    font-size: 13px;
    font-weight: 400;
    line-height: 18px;

    /* Or the name would stand on the foot of the sign. */
    > :global(svg) {
      align-self: center;
    }
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
