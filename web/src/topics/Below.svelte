<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { whole } from '../window/whole';
  import None from './None.svelte';
  import type { Typing } from './typing.svelte';

  /** What stands at the field while somebody types: under it, on the phone above it. */
  type Props = {
    typing: Typing;
    isPhone: boolean;
    /** The swarm whose topics these are, if she is in several. */
    within: string | null;
  };
  let { typing, isPhone, within }: Props = $props();

  const words = $derived(typing.words.trim());
  const isNone = $derived(typing.hits.length === 0);

  /** The field keeps the focus, or the keyboard of the phone would go. */
  const stay = (event: Event) => event.preventDefault();
</script>

<!-- Until that is known only its place is there. -->
{#snippet none()}
  <span class="none" style:visibility={typing.isUnsure ? 'hidden' : null}>
    {#if within}<None {words} {within} />{:else}No topic is called <b>{words}</b>{/if}
  </span>
{/snippet}

{#if words && isPhone}
  {const { beside } = $derived(typing)}
  <!-- Beside an old name the others stand whole or not at all, and it comes last: they stay where
       they are. -->
  {#key beside}
    <div class="ways" {@attach whole}>
      {#if isNone}{@render none()}{/if}
      {#if typing.canSearch}
        <button data-whole={beside && 'last'} onclick={() => typing.search()}>Search posts</button>
      {/if}
      {#if typing.away}
        <button
          class="away"
          data-whole={beside && ''}
          onpointerdown={stay}
          onclick={typing.away.show}
        >
          {typing.away.says}
          {typing.away.arrow}
        </button>
      {/if}
      {#if beside}
        <button class="old" onpointerdown={stay} onclick={() => typing.open(beside)}>
          #{beside}
        </button>
      {/if}
    </div>
  {/key}
{:else if words && (typing.canSearch || !typing.isUnsure)}
  <div class="below">
    {#each typing.under as name (name)}
      <button class={{ lit: name === typing.best }} onclick={() => typing.open(name)}>
        <span class="name">{name}</span>
        {#if name === typing.best}<kbd>↵</kbd>{/if}
      </button>
    {:else}
      {@render none()}
    {/each}
    {#if typing.canSearch}
      <button class={{ lit: typing.best === null }} onclick={() => typing.search()}>
        Search posts
        {#if typing.best === null}<kbd>↵</kbd>{/if}
      </button>
    {/if}
  </div>
{/if}

<style>
  button {
    display: flex;
    align-items: center;
    color: var(--text-2);
    font-weight: 500;

    &:hover {
      color: var(--text-1);
    }
  }

  .none {
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    overflow-wrap: anywhere;
  }

  b {
    color: var(--text-1);
    font-weight: 500;
  }

  .below {
    button {
      width: 100%;
      height: 32px;
      padding: 0 10px 0 34px;
      border-radius: 7px;
    }

    .none {
      display: block;
      padding: 5px 10px 7px 34px;
    }

    .lit {
      background: var(--on);
      color: var(--text-1);
    }
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  kbd {
    margin-left: auto;
    padding-left: 8px;
    color: var(--text-3);
    font: inherit;
    font-size: 12px;
  }

  .ways {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 42px;
    padding: 0 0 6px 4px;

    .none {
      overflow: hidden;
      color: var(--text-1);
      font-size: 15px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    button {
      flex: none;
      height: 34px;
      padding: 0 13px;
      border-radius: 17px;
      background: var(--on);
      font-size: 14px;
      white-space: nowrap;
    }

    [data-whole] {
      flex: 0 1 auto;
      overflow: hidden;
      min-width: 0;

      &:global([hidden]) {
        display: none;
      }
    }

    :is(.away, .old) {
      background: var(--edge-strong);
      color: var(--text-1);
    }

    /* Room for a finger. */
    .old {
      position: relative;

      &::after {
        position: absolute;
        inset: -5px 0;
        content: '';
      }
    }
  }
</style>
