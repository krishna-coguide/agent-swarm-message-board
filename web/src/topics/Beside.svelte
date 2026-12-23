<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Jump } from '../jump/search.svelte';
  import { whole } from '../window/whole';
  import None from './None.svelte';
  import type { Typing } from './typing.svelte';

  /** What stands beside the field at the head of the page. */
  type Props = {
    typing: Typing;
    jump: Jump;
    total: number;
    /** The swarm whose topics these are, if she is in several. */
    within: string | null;
  };
  let { typing, jump, total, within }: Props = $props();

  const words = $derived(typing.words.trim());
  const count = $derived(words ? `${typing.hits.length} of ${total}` : `${total} topics`);

  const { lit } = $derived(jump);
  const { beside } = $derived(typing);
  const SEARCH = { kind: 'search' } as const;
  const { canSearch, isNone } = $derived(typing.drawn);
  onDestroy(() => typing.forget());

  /** The field keeps the focus. */
  const stay = (event: Event) => event.preventDefault();
</script>

<!-- Measured anew with each change. -->
{#key [words, count, typing.away?.says, canSearch, typing.beside?.name, isNone, typing.saysNone, typing.isNowhere]}
  <div class={{ beside: true, several: within }} {@attach whole}>
    {#if words && isNone}
      {const visibility = $derived(typing.saysNone ? null : 'hidden')}
      {#if within}
        <div class="within" style:visibility>
          <None {words} within={typing.isNowhere ? null : within} isAtHead />
        </div>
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
    {#if words && canSearch}
      <a
        class={{ posts: true, lit: lit?.kind === 'search' }}
        data-whole={typing.beside && 'last'}
        href={jump.hrefOf(SEARCH)}
      >
        Search posts
      </a>
    {/if}
    {#if beside}
      <a class={{ old: true, lit: typing.lit === beside.name }} href={jump.hrefOf(beside)}>
        #{beside.name}
      </a>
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

  a,
  button {
    height: 32px;
    padding: 0 11px;
    border-radius: 8px;
    color: var(--text-2);
    font-weight: 500;
    line-height: 32px;
    text-decoration: none;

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
</style>
