<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { whole } from '../window/whole';
  import None from './None.svelte';
  import type { Typing } from './typing.svelte';

  /** What stands beside the field at the head of the page. */
  type Props = {
    typing: Typing;
    total: number;
    /** The swarm whose topics these are, if she is in several. */
    within: string | null;
  };
  let { typing, total, within }: Props = $props();

  const words = $derived(typing.words.trim());
  const count = $derived(words ? `${typing.hits.length} of ${total}` : `${total} topics`);

  /** The field keeps the focus. */
  const stay = (event: Event) => event.preventDefault();
</script>

<!-- Measured anew with each change. -->
{#key [words, count, typing.away?.says, typing.canSearch, typing.beside]}
  <div class={{ beside: true, several: within }} {@attach whole}>
    {#if words && !typing.hits.length}
      {const visibility = $derived(typing.isUnsure ? 'hidden' : null)}
      {#if within}
        <div class="within" style:visibility><None {words} {within} isAtHead /></div>
      {:else}
        <span data-whole style:visibility>No topic is called <b>{words}</b></span>
        <span class="that" style:visibility>No topic is called that</span>
      {/if}
    {:else}
      <span class="count">{count}</span>
    {/if}
    {#if typing.away}
      <button class="away" data-whole onpointerdown={stay} onclick={typing.away.show}>
        {typing.away.says} <i>{typing.away.arrow}</i>
      </button>
    {/if}
    {#if words && typing.canSearch}
      <button
        class={{ posts: true, lit: typing.best === null }}
        data-whole={typing.beside && 'last'}
        onpointerdown={stay}
        onclick={() => typing.search()}
      >
        Search posts{#if typing.best === null}<kbd>↵</kbd>{/if}
      </button>
    {/if}
    {#if typing.beside}
      {const { beside } = $derived(typing)}
      {const isLit = $derived(typing.best === beside)}
      <button
        class={{ old: true, lit: isLit }}
        onpointerdown={stay}
        onclick={() => beside && typing.open(beside)}
      >
        #{beside}{#if isLit}<kbd>↵</kbd>{/if}
      </button>
    {/if}
  </div>
{/key}

<style>
  .beside {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 6px;
    min-width: 0;
    /* The same without a button in it: `whole` may hide the last one. */
    height: 32px;
    color: var(--text-3);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;

    > * {
      flex: none;
    }

    > [data-whole] {
      flex: 0 1 auto;
      overflow: hidden;
      min-width: 0;
    }

    > .that {
      display: none;
    }

    > :global([hidden] + .that) {
      display: block;
    }
  }

  span,
  .within {
    padding: 0 8px 0 4px;
  }

  .beside > .within {
    flex: 0 1 auto;
    min-width: 0;
  }

  /* It keeps its place, however long the sentence before it is. */
  .several > .posts {
    order: 1;
    margin-left: auto;
  }

  b {
    color: var(--text-1);
    font-weight: 500;
  }

  button {
    height: 32px;
    padding: 0 11px;
    border-radius: 8px;
    color: var(--text-2);
    font-weight: 500;

    &:hover {
      box-shadow: inset 0 0 0 1px var(--edge-strong);
    }
  }

  .away {
    padding: 0 8px 0 4px;
  }

  .old {
    padding: 0 8px;
  }

  i {
    margin-left: 4px;
    color: var(--text-3);
    font-style: normal;
  }

  .posts {
    margin-left: 4px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
  }

  .lit {
    background: var(--on);
    color: var(--text-1);
  }

  kbd {
    margin-left: 7px;
    color: var(--text-3);
    font: inherit;
    font-size: 12px;
  }
</style>
