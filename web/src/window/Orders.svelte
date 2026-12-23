<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { type Snippet, tick } from 'svelte';
  import { FOLLOWING, leadTo } from '../frame/leads';
  import Icon from '../parts/Icon.svelte';

  /** The line between the head of a list and its rows. */
  type Props = {
    /** Null: without the two words, only for what is new. */
    chosen: 'newest' | 'best' | null;
    /** The best ones are known. */
    canBest?: boolean;
    /** What is new has its place here, and below it stay 8 free. */
    isLow?: boolean;
    onchoose?: (isBest: boolean) => void;
    /** The swarm in which she can make her first feed. Null if she has one or follows something. */
    firstFeedIn?: string | null;
    /** At its end. */
    children?: Snippet;
  };
  let {
    chosen,
    canBest = false,
    isLow = false,
    onchoose,
    firstFeedIn = null,
    children,
  }: Props = $props();

  /** The list is another one then, and the hand stays on the word it has pressed, unless she is writing. */
  async function choose(isBest: boolean): Promise<void> {
    onchoose?.(isBest);
    await tick();
    if (document.activeElement !== document.body) return;
    const pressed = document.querySelector<HTMLElement>('.order [aria-pressed="true"]');
    pressed?.focus({ preventScroll: true });
  }
</script>

{#if chosen}
  <div class={{ order: true, low: isLow }} role="group" aria-label="Order">
    <button aria-pressed={chosen === 'newest'} onclick={() => void choose(false)}>Newest</button>
    <button aria-pressed={chosen === 'best'} disabled={!canBest} onclick={() => void choose(true)}>
      Best
    </button>
    {#if firstFeedIn}
      <a href={leadTo(firstFeedIn, FOLLOWING)}>A feed of your own<Icon name="next" size={12} /></a>
    {/if}
    {@render children?.()}
  </div>
{:else}
  <div class="order alone">{@render children?.()}</div>
{/if}

<style>
  /* Its right edge stands under that of New post. The line keeps its height. */
  .order > :global(.fresh) {
    margin-block: -5px;
    margin-left: auto;
  }

  .order {
    display: flex;
    gap: 16px;
    padding: 2px 18px 5px 14px;
    color: var(--text-3);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 16px;

    /* As the heading whose place it takes. */
    &:not(:first-child, :global(.corner + *)) {
      padding-top: 16px;
    }

    /* What is new stands alone, 8 above the first row, and the line is there before it is. */
    &.alone {
      min-height: 31px;
      padding-bottom: 13px;

      > :global(.fresh) {
        margin-left: 0;
      }
    }

    a {
      display: flex;
      align-items: center;
      gap: 2px;
      margin-left: auto;
      color: inherit;
      text-decoration: none;
      white-space: nowrap;
    }

    button,
    a {
      position: relative;

      &:enabled:hover,
      &:any-link:hover,
      &[aria-pressed='true'] {
        color: var(--text-1);
      }

      /* Larger to the finger than the word. */
      &::after {
        position: absolute;
        inset: -9px -8px;
        content: '';
      }
    }
  }

  :global([data-width='middle']) .order {
    padding-inline: 12px 14px;
  }

  :global([data-width='narrow']) .order {
    padding-inline: 10px 14px;
  }

  :global([data-width='phone']) .order {
    padding-inline: 18px;

    /* As far as the rows leave room. */
    > a::after {
      inset: -16px -12px -5px;
    }

    > :global(.fresh) {
      position: relative;
      margin-block: -9px;
    }

    /* Larger to the finger, as far as the first row leaves room. */
    > :global(.fresh)::after {
      position: absolute;
      inset: 0 0 -4px;
      content: '';
    }
  }
</style>
