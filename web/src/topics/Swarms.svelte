<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Swarm } from '../frame/swarm';
  import { onlyFirst } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import { popoverOver } from '../parts/over';
  import { topicsOf } from '../router';

  /** On the phone: all her swarms, below the name of the page. `at` is the one whose topics stand there. */
  let { swarms, at }: { swarms: readonly Swarm[]; at: string } = $props();

  const id = $props.id();
</script>

<!-- The name and the number belong to it, for a finger, and as much around them as it needs: the
     name goes up when the line drops, and a thumb may be on its way. -->
<button popovertarget={id} aria-label="Other swarms" onclick={onlyFirst}>
  <Icon name="unfold" />
</button>
<nav {id} popover aria-label="Topics of your swarms" {@attach popoverOver}>
  {#each swarms as { name, word } (name)}
    {#if word && name !== at}
      <span class="one"><Icon name="swarm" size={18} /><b>{name}</b><i>{word}</i></span>
    {:else}
      <a class="one" href={topicsOf(name)} aria-current={name === at ? 'page' : undefined}>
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
    position: fixed;
    inset: 56px auto auto 10px;
    overflow: hidden auto;
    min-width: 230px;
    max-width: calc(100vw - 20px);
    max-height: calc(100dvh - 130px);
    padding: 6px;
    border: 0;
    border-radius: 13px;
    background: var(--field);
    box-shadow:
      0 0 0 1px var(--edge-strong),
      0 14px 40px #0007;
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
</style>
