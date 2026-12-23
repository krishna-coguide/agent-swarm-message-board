<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { getNow } from '../parts/clock.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { Follows } from '../wire';
  import { isBeyondRoom, keepsRoom } from './keepsRoom';
  import Naming from './Naming.svelte';
  import Sentence from './Sentence.svelte';
  import type { Offered } from './offered.svelte';
  import type { Shaping } from './shaping.svelte';
  import { aheadOf, smallLineOf, spokenLine } from './smallLine';

  type Props = {
    shaping: Shaping;
    /** Out of the sentence, and what it is called there. */
    back: { label: string; go: () => void };
    /** Beside it: what is new. */
    beside?: Snippet;
    /** In the place of both. */
    title?: Snippet;
    offered: Offered;
    /** The id of the list with the names. */
    list: string;
    /** Escape, with nothing open any more. */
    onleave: () => void;
  };
  let { shaping, offered, list, back, beside, title, onleave }: Props = $props();

  let sentence: Sentence;
  let all: HTMLElement;
  export function focus(): void {
    sentence.focus();
  }

  function putBack(part: Follows, isByKey: boolean): void {
    shaping.putBack(part);
    // The button is gone with that. A finger would get a keyboard.
    if (isByKey) sentence.focus();
  }

  // Each is one and the same, or with every letter it would begin anew.
  const roomForNames = keepsRoom(1);
  const roomForWords = keepsRoom(0);

  const now = getNow();
  const moment = $derived(shaping.momentAt(now()));
  const small = $derived(smallLineOf(moment, now()));

  /** Not where the line speaks of something else. */
  const ahead = $derived(moment.naming || moment.last ? '' : aheadOf(shaping.hand, shaping.done));
</script>

<header>
  {#if title}
    {@render title()}
  {:else}
    <div class="top">
      <button type="button" data-leads onclick={back.go}>
        <Icon name="back" size={16} />{back.label}
      </button>
      {@render beside?.()}
    </div>
  {/if}
  <!-- While she chooses, no name slips away from under her hand, nor does one of her feeds on her way to it
    out of the name: only what she writes makes the head higher. -->
  <div {@attach shaping.choosing ? roomForNames : shaping.needsRoom && roomForWords}>
    <div class="all" bind:this={all}>
      <Sentence
        bind:this={sentence}
        {shaping}
        {offered}
        {list}
        {onleave}
        isBeyondRoom={() => isBeyondRoom(all)}
        line={spokenLine(small)}
      />
      <Naming {shaping} {moment} {small} before={ahead} onback={putBack} />
    </div>
  </div>
</header>

<style>
  header {
    flex: none;
    padding: 14px 20px 14px 24px;
    box-shadow: inset -1px 0 var(--edge);
  }

  .all {
    display: flow-root;
  }

  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    /* What comes beside the way out is higher, and moves nothing. */
    height: 24px;
    margin: 0 0 6px -5px;
  }

  button {
    display: flex;
    align-items: center;
    gap: 3px;
    height: 24px;
    color: var(--text-2);
    font-size: 13px;
    font-weight: 500;

    &:hover {
      color: var(--text-1);
    }
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) header {
    padding-inline: 20px 14px;
  }

  :global([data-width='narrow']) header {
    padding-left: 18px;
  }

  :global([data-width='phone']) {
    header {
      padding: 0 18px 14px;
      box-shadow: none;
    }

    .top {
      height: 48px;
      margin-bottom: 2px;
    }

    button {
      height: 48px;
      font-size: 15px;

      > :global(svg) {
        width: 18px;
        height: 18px;
      }
    }
  }
</style>
