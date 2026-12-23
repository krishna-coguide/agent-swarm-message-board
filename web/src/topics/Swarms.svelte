<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Swarm } from '../frame/swarm';
  import { onlyFirst } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import { popoverOver } from '../parts/over';

  /** All her swarms, below the name of the page that shows one of them. */
  type Props = {
    swarms: readonly Swarm[];
    /** The one that stands there. */
    at: string;
    /** What the list is called. */
    label: string;
    leadTo: (swarm: string) => string;
    /** The name, where it does not always end at the same height. */
    under?: HTMLElement;
  };
  let { swarms, at, label, leadTo, under }: Props = $props();

  const id = $props.id();
  /** Of the name, in pixels, as it stood when she pressed it: nothing moves the open list. */
  let place = $state.raw<{ left: number; bottom: number } | null>(null);
  let width = 0;
  function open({ newState }: ToggleEvent): void {
    if (newState !== 'open' || !under) return;
    place = under.getBoundingClientRect();
    width = innerWidth;
  }
  let list: HTMLElement;
  /** In a page of another width it would hang beside the name, or beside the page. */
  function resized(): void {
    if (under && innerWidth !== width) list.hidePopover();
  }
</script>

<svelte:window onresize={resized} />

<!-- The name and the number belong to it, for a finger, and as much around them as it needs: the
     name goes up when the line drops, and a thumb may be on its way. -->
<button popovertarget={id} aria-label="Other swarms" onclick={onlyFirst}>
  <Icon name="unfold" />
</button>
<nav
  bind:this={list}
  {id}
  popover
  class={{ under: place }}
  style:--name-left={place && `${place.left}px`}
  style:--name-bottom={place && `${place.bottom}px`}
  aria-label={label}
  onbeforetoggle={open}
  {@attach popoverOver}
>
  {#each swarms as { name, word } (name)}
    {#if word && name !== at}
      <span class="one"><Icon name="swarm" size={18} /><b>{name}</b><i>{word}</i></span>
    {:else}
      <a class="one" href={leadTo(name)} aria-current={name === at ? 'page' : undefined}>
        <Icon name="swarm" size={18} /><b>{name}</b>
      </a>
    {/if}
  {/each}
</nav>

<style>
  button {
    display: inline-block;
    margin-left: 6px;
    color: var(--text-3);
    vertical-align: -3px;

    &::after {
      position: absolute;
      inset: -12px 0 -10px;
      content: '';
    }
  }

  nav {
    --top: 56px;

    position: fixed;
    inset: var(--top) auto auto 10px;
    overflow: hidden auto;
    min-width: 230px;
    max-width: calc(100vw - 20px);
    max-height: calc(100dvh - var(--top) - 74px);
    padding: 6px;
    border: 0;
    border-radius: 13px;
    background: var(--field);
    box-shadow:
      0 0 0 1px var(--edge-strong),
      0 14px 40px #0007;
  }

  .under {
    --top: calc(var(--name-bottom) + 12px);

    left: calc(var(--name-left) - 18px);
    font-weight: 400;
    letter-spacing: normal;
    white-space: normal;
  }

  :global([data-width='phone']) .under {
    --top: calc(var(--name-bottom) + 6px);

    left: calc(var(--name-left) - 8px);
  }

  .one {
    display: flex;
    align-items: center;
    gap: 11px;
    min-height: 44px;
    padding: 6px 12px;
    border-radius: 9px;
    color: var(--text-3);
    font-size: 16px;
    line-height: 20px;
    text-decoration: none;
  }

  b {
    flex: 1;
    min-width: 0;
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  a b {
    color: var(--text-2);
  }

  a[aria-current] {
    background: var(--on);
    color: var(--text-1);

    b {
      color: var(--text-1);
    }
  }

  i {
    flex: none;
    font-size: 13px;
    font-style: normal;
  }

  @media (pointer: fine) {
    .under {
      min-width: 220px;
    }

    .under .one {
      gap: 10px;
      min-height: 34px;
      padding: 4px 10px;
      font-size: 14.5px;
    }
  }
</style>
