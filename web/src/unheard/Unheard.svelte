<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import { HOST } from '../door/hall';
  import SignOut from '../frame/SignOut.svelte';
  import { getNow } from '../parts/clock.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { SigningOut } from '../signOut';
  import { isClosed, saysOf, type Silent } from './says';

  type Props = {
    one: Silent & { readonly back?: number | null };
    /** Where what she had begun there is seen. */
    href: string;
    isOpen: boolean;
    signOut: SigningOut;
  };
  let { one, href, isOpen, signOut }: Props = $props();

  const now = getNow();
  const says = $derived(saysOf(one, now()));
  const isBack = $derived(Boolean(one.back));
  /** Nothing can be opened but her own words. */
  const isLink = $derived(one.hasWords && isClosed(one) && !isBack);
  const first = untrack(() => says.first);
  const isAnother = $derived(says.first !== first);
  let height = $state(0);
  /** What it says by now may be shorter, and nothing below it may move. */
  const heldHeight = $derived(isAnother ? untrack(() => height) : null);
</script>

{#snippet inside()}
  {#if says.small === null}
    <span class="bird"><Bird name={HOST} size={36} /></span>
  {:else}
    <span class="sign"><Icon name="swarm" size={18} /></span>
  {/if}
  <span class={{ body: true, wide: says.way === 'Sign out' }}>
    <span class="words">
      <span class="title">
        {#if says.second}{says.first}. <span>{says.second}</span>{:else}{says.first}{/if}
      </span>
      <span class="small">
        {#if says.small === null}<b>Qualm</b> at the door{:else}{says.small}{/if}
      </span>
    </span>
    {#if says.way === 'Sign out'}
      <SignOut me={one.name} {signOut} sign={null} />
    {:else if says.way}
      <!-- To the swarm and not to its door: only there is it known why nobody is let in. -->
      <a class="way" href="/s/{one.swarm}/" aria-label="{says.way} to {one.swarm}">{says.way}</a>
    {/if}
  </span>
{/snippet}

{#if isLink}
  <a
    class="row"
    {href}
    aria-current={isOpen ? 'true' : undefined}
    data-swarm={one.swarm}
    style:min-height={heldHeight && `${heldHeight}px`}
    bind:offsetHeight={height}
  >
    {@render inside()}
  </a>
{:else}
  <div
    class={{ row: true, back: isBack }}
    style:min-height={heldHeight && `${heldHeight}px`}
    bind:offsetHeight={height}
  >
    {@render inside()}
  </div>
{/if}

<style>
  .row {
    display: grid;
    grid-template-columns: 36px 1fr;
    /* Higher than what it says, it says that where it did before. */
    align-content: start;
    gap: 0 14px;
    padding: 12px 20px 12px 14px;
    border-radius: 11px 0 0 11px;
    text-decoration: none;
    scroll-margin: 12px;

    &:where(a):hover {
      background: var(--hover);
    }

    &[aria-current] {
      background: var(--sheet);
      box-shadow:
        inset 1px 0 var(--edge),
        inset 0 1px var(--edge),
        inset 0 -1px var(--edge);
    }

    &:focus-visible {
      outline-offset: -2px;
    }
  }

  .sign {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 9px;
    background: var(--on);
    color: var(--text-3);
  }

  .body {
    display: flex;
    align-items: center;
    gap: 12px 14px;
    min-width: 0;
  }

  .words {
    flex: 1;
    min-width: 0;
  }

  /* The button goes below where the sentence has no room beside it. */
  .wide {
    flex-wrap: wrap;

    > .words {
      flex-basis: max-content;
    }
  }

  .title {
    display: block;
    margin-bottom: 3px;
    color: var(--text-1);
    font-size: 14.5px;
    font-weight: 500;
    line-height: 20px;
    text-wrap: pretty;
    overflow-wrap: anywhere;

    > span {
      display: inline-block;
    }
  }

  /* As a row that she has read. */
  .back .title {
    color: var(--text-2);
    font-weight: 400;
  }

  .small {
    display: block;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;

    b {
      margin-right: 4px;
      color: var(--text-2);
      font-weight: 500;
    }
  }

  .way,
  .body > :global(button) {
    position: relative;
    flex: none;
    max-width: 100%;
    padding: 6px 12px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-weight: 500;
    line-height: 20px;
    text-align: center;
    text-decoration: none;
    text-wrap: balance;
    overflow-wrap: anywhere;

    &:hover {
      background: var(--hover);
    }

    &:active {
      background: var(--press);
    }
  }

  /* It takes the place of the small line and the button. */
  .body:has(> :global(.question)) {
    row-gap: 0;

    .small {
      display: none;
    }

    > :global(.question) {
      flex-basis: 100%;
      padding: 0;
      color: var(--text-1);
    }

    :global(.answers) {
      gap: 28px;
      justify-content: start;
    }
  }

  :global([data-width='middle']) .row,
  :global([data-width='narrow']) .row {
    grid-template-columns: 32px 1fr;
    gap: 0 12px;
    padding: 12px 14px 12px 12px;
  }

  :global([data-width='middle']),
  :global([data-width='narrow']) {
    .sign,
    .bird :global(svg) {
      width: 32px;
      height: 32px;
    }
  }

  :global([data-width='narrow']) .row {
    padding: 12px 12px 12px 10px;
  }

  :global([data-width='phone']) {
    .row {
      padding: 13px 18px;
      border-radius: 0;

      &[aria-current] {
        background: none;
        box-shadow: none;
      }
    }

    .title {
      font-size: 15.5px;
      line-height: 21px;
    }

    .way,
    .body > :global(button) {
      padding: 9px 14px;

      /* 44 for a finger, but not over the row beside it. */
      &::after {
        position: absolute;
        inset: -3px -18px -3px -8px;
        content: '';
      }
    }
  }
</style>
