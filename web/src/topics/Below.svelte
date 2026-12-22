<script lang="ts">
  import type { Typing } from './typing.svelte';

  /** What stands at the field while somebody types: under it, on the phone above it. */
  type Props = {
    typing: Typing;
    isPhone: boolean;
    /** On the phone: what is found and out of sight, and the way there. */
    away?: { says: string; show: () => void } | null;
  };
  let { typing, isPhone, away = null }: Props = $props();

  const SHOWN = 3;
  const words = $derived(typing.words.trim());
  const isNone = $derived(typing.hits.length === 0);

  /** The field keeps the focus, or the keyboard of the phone would go. */
  const stay = (event: Event) => event.preventDefault();
</script>

{#snippet none()}<span class="none">No topic is called <b>{words}</b></span>{/snippet}

{#if words && isPhone}
  <div class="ways">
    {#if isNone}{@render none()}{/if}
    {#if typing.canSearch}
      <button onclick={() => typing.search()}>Search posts</button>
    {/if}
    {#if away}
      <button class="away" onpointerdown={stay} onclick={away.show}>{away.says}</button>
    {/if}
  </div>
{:else if words}
  <div class="below">
    {#each typing.hits.slice(0, SHOWN) as name, index (name)}
      <button class={{ first: index === 0 }} onclick={() => typing.open(name)}>
        <span class="name">{name}</span>
        {#if index === 0}<kbd>↵</kbd>{/if}
      </button>
    {:else}
      {@render none()}
    {/each}
    {#if typing.canSearch}
      <button class={{ first: isNone }} onclick={() => typing.search()}>
        Search posts
        {#if isNone}<kbd>↵</kbd>{/if}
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

    .first {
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

    .away {
      background: var(--edge-strong);
      color: var(--text-1);
    }
  }
</style>
