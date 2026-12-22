<script lang="ts">
  import { whole } from '../window/whole';
  import type { Typing } from './typing.svelte';

  /** What stands beside the field at the head of the page. */
  let { typing, total }: { typing: Typing; total: number } = $props();

  const words = $derived(typing.words.trim());
  const count = $derived(words ? `${typing.hits.length} of ${total}` : `${total} topics`);

  /** The field keeps the focus. */
  const stay = (event: Event) => event.preventDefault();
</script>

<!-- Measured anew with each change. -->
{#key [words, count, typing.away?.says, typing.canSearch]}
  <div class="beside" {@attach whole}>
    {#if words && !typing.hits.length}
      {const visibility = $derived(typing.isUnsure ? 'hidden' : null)}
      <span data-whole style:visibility>No topic is called <b>{words}</b></span>
      <span class="that" style:visibility>No topic is called that</span>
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
        onpointerdown={stay}
        onclick={() => typing.search()}
      >
        Search posts{#if typing.best === null}<kbd>↵</kbd>{/if}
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

  span {
    padding: 0 8px 0 4px;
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
