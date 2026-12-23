<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  /** What gives way so that the name of the swarm stands whole. */
  export type Fit = { isSign: boolean; isFreshBelow: boolean; isOfflineBelow: boolean };

  // The widest that can come beside a name, with the gap of 8 before it: measured on `200+ new`, on the
  // phone, where it is larger.
  export const FRESH_PX = 107;
  export const OFFLINE_PX = 188;
</script>

<script lang="ts">
  import { FOLLOWING, leadTo } from '../frame/leads';
  import type { Swarm } from '../frame/swarm';
  import type { Width } from '../frame/width';
  import { halvesOf } from '../parts/name';
  import Swarms from '../topics/Swarms.svelte';

  /** The heading of Following for whoever is in several swarms: which one it is of, and the way to the
   * others. */
  type Props = {
    swarm: string;
    swarms: readonly Swarm[];
    width: Width;
    heading?: HTMLElement;
    /** With each new width, and never because of what stands beside it. */
    onfit?: (fit: Fit) => void;
  };
  let { swarm, swarms, width, heading = $bindable(), onfit }: Props = $props();

  // Each with the gap before it.
  const ARROW_PX = 21;
  const SIGN_PX = 46;
  const postPx = $derived({ phone: 0, narrow: SIGN_PX, middle: 121, full: 121 }[width]);
  const leastPx = $derived(width === 'phone' ? 0 : SIGN_PX);

  let room = $state(0);
  let whole = $state(0);
  let alone = $state(0);
  // First what is new goes down, then the name takes two lines, then New post becomes its sign, and only
  // then the name of the swarm breaks.
  const lines = $derived.by(() => {
    if (room - whole - ARROW_PX >= postPx) return 1;
    return room - alone - ARROW_PX >= leastPx ? 2 : 3;
  });
  function measured(sizes: { room?: number; whole?: number; alone?: number }): void {
    room = sizes.room ?? room;
    whole = sizes.whole ?? whole;
    alone = sizes.alone ?? alone;
    const free = room - whole - ARROW_PX - postPx;
    onfit?.({
      isSign: free < 0 && room - alone - ARROW_PX < postPx,
      isFreshBelow: free < FRESH_PX,
      isOfflineBelow: free < OFFLINE_PX,
    });
  }

  let name = $state<HTMLElement>();
</script>

<div bind:this={name} class={{ name: true, two: lines > 1, whole: lines < 3 }}>
  <h1 bind:this={heading} tabindex="-1" aria-label="Following in {swarm}">
    {#if lines === 1}Following in {swarm}{:else}
      Following in<br />{#each lines === 2 ? [swarm] : halvesOf(swarm) as part, at (at)}
        {#if at > 0}<br />{/if}{part}{/each}{/if}
  </h1>
  <Swarms
    {swarms}
    at={swarm}
    label="Following in your swarms"
    leadTo={(swarm) => leadTo(swarm, FOLLOWING)}
    under={name}
  />
</div>
<div
  class="room"
  aria-hidden="true"
  bind:clientWidth={() => room, (width) => measured({ room: width })}
>
  <b bind:offsetWidth={() => whole, (width) => measured({ whole: width })}>Following in {swarm}</b>
  <b bind:offsetWidth={() => alone, (width) => measured({ alone: width })}>{swarm}</b>
</div>

<style>
  .name,
  b {
    font-size: 18px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  .name {
    position: relative;
    min-width: 0;
    padding: 5px 0;
    line-height: 24px;
    overflow-wrap: anywhere;

    /* Behind a space, 5 from the name. It makes no line higher. */
    :global(button) {
      height: 16px;
      margin-left: 1px;
      line-height: 0;
    }
  }

  /* As measured, to a whole pixel, and the arrow never begins a line. */
  .whole {
    white-space: nowrap;
  }

  /* Two lines stand in the middle of what one takes, and a third makes the head higher. */
  .two {
    margin: -4px 0;
    padding: 0;
    line-height: 21px;
  }

  h1 {
    display: inline;
    color: var(--text-1);
    font: inherit;

    /* Only a script brings the focus here. */
    &:focus-visible {
      outline: 0;
    }
  }

  .room {
    position: absolute;
    inset: 0 0 auto;
    height: 0;
    overflow: hidden;
    visibility: hidden;

    b {
      display: block;
      width: max-content;
      white-space: nowrap;
    }
  }

  :global([data-width='phone']) {
    .name {
      padding: 0;
    }

    .two {
      margin: 0 0 3px;
    }
  }
</style>
