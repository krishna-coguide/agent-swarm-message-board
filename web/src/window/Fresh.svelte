<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Icon from '../parts/Icon.svelte';

  type Props = {
    /** `many`: more than 200. */
    waiting: number | 'many';
    /** Said only if nothing new waits: so many that are not new to her. */
    waitingRead?: number;
    letIn: () => void;
    /** Only the arrow and the number. */
    isShort?: boolean;
    /** There was room for the word with fewer, and without it the button stays about as wide: a hand
     * may be on its way there. */
    isRoomy?: boolean;
  };
  let { waiting, waitingRead = 0, letIn, isShort = false, isRoomy = false }: Props = $props();

  const all = $derived(waiting || (waitingRead > 200 ? 'many' : waitingRead));
  const count = $derived(all === 'many' ? '200+' : all);
  const word = $derived(waiting ? 'new' : 'more');

  /** The next letter still belongs to the search. Else it would be a key, and could vote. On a phone the
   * keyboard goes: it lies over what has come, and an iPhone may leave the caret where it is. */
  function keepCaret(event: MouseEvent & { currentTarget: Element }): void {
    const field = document.activeElement;
    if (!(field instanceof HTMLElement && field.matches('search input'))) return;
    if (event.currentTarget.closest('[data-width=phone]')) field.blur();
    else event.preventDefault();
  }
</script>

<button
  class={{ fresh: true, more: !waiting, wide: isShort && isRoomy }}
  data-key="n"
  aria-label="{count} {word}"
  onmousedown={keepCaret}
  onclick={letIn}
>
  <!-- From where she stands the way to what is not new can lead up or down. -->
  {#if waiting}<Icon name="send" size={14} />{/if}{count}{isShort ? '' : ` ${word}`}
</button>

<style>
  .fresh {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 10px 0 7px;
    border-radius: 13px;
    background: var(--on);
    color: var(--text-1);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;
  }

  .wide {
    justify-content: center;
    min-width: 74px;
  }

  .more {
    padding-left: 10px;
  }

  .fresh:hover {
    background: var(--edge-strong);
  }

  .fresh:active {
    background: var(--press);
  }

  :global([data-width='phone']) .fresh {
    height: 34px;
    padding: 0 14px 0 10px;
    border-radius: 17px;
  }

  :global([data-width='phone']) .wide {
    min-width: 82px;
  }

  :global([data-width='phone']) .more {
    padding-left: 14px;
  }
</style>
