<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onlyFirst } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import LetOthersIn from '../parts/LetOthersIn.svelte';
  import { popoverOver } from '../parts/over';

  let { swarm }: { swarm: string } = $props();

  const id = $props.id();
</script>

<!-- It lies open in the side. Where there is no room for that, a button opens it. -->
<button type="button" popovertarget={id} onclick={onlyFirst}>
  <Icon name="plus" size={18} /><span>Let others in</span>
</button>
<section {id} popover aria-labelledby="{id}-name" {@attach popoverOver}>
  <h2 id="{id}-name">Let others in</h2>
  <LetOthersIn {swarm} isMorning />
</section>

<style>
  button {
    display: none;
    align-items: center;
    gap: 11px;
    height: 32px;
    padding: 0 10px;
    border-radius: 8px;
    color: var(--text-2);
    font-weight: 500;

    > :global(svg) {
      color: var(--text-3);
    }

    &:hover {
      background: var(--hover);
      color: var(--text-1);
    }
  }

  section {
    display: block;
    position: static;
    width: auto;
    margin: 0;
    padding: 0 2px 4px;
    border: 0;
    background: none;
    color: inherit;
  }

  h2 {
    margin-bottom: 10px;
    padding: 0 8px;
    color: var(--text-1);
    font-size: 15px;
    font-weight: 650;
    line-height: 20px;
  }

  /* In the side the signs stand a little above the middle of their words. */
  @media (min-height: 760px) {
    :global([data-width]:not([data-width='phone'])) section :global(dt button) {
      position: relative;
      top: -2px;
    }
  }

  @media (max-height: 759px) {
    :global([data-width]:not([data-width='phone'])) {
      button {
        display: flex;
        width: 100%;
      }

      section {
        position: fixed;
        inset: auto auto 20px 264px;
        width: 300px;
        max-height: calc(100dvh - 40px);
        padding: 20px 14px 6px;
        overflow-y: auto;
        border-radius: 11px;
        background: var(--field);
        box-shadow:
          0 0 0 1px var(--edge-strong),
          0 10px 30px #0004;

        &:not(:popover-open) {
          display: none;
        }
      }

      h2 {
        margin-bottom: 14px;
        font-size: 18px;
        line-height: 24px;
      }
    }
  }

  :global([data-width='phone']) {
    button {
      display: flex;
      gap: 6px;
      height: auto;
      margin-left: auto;
      padding: 0;
      font-size: 15px;
      line-height: 21px;
    }

    section {
      position: fixed;
      inset: auto 0 0;
      width: 100%;
      max-height: 100dvh;
      padding: 26px 20px 30px;
      overflow-y: auto;
      border-radius: 30px 30px 0 0;
      background: var(--ground);
      box-shadow: 0 0 0 1px var(--edge-strong);

      &:not(:popover-open) {
        display: none;
      }
    }

    h2 {
      margin-bottom: 18px;
      padding: 0;
      font-size: 24px;
      letter-spacing: -0.02em;
      line-height: 30px;
    }
  }
</style>
