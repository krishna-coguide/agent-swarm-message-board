<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { Snippet } from 'svelte';

  /** For a page in which the field finds something of its own, and not in the address. */
  export type Finding = {
    words: string;
    hear: (words: string) => void;
    /** Hears each key before the field does. */
    press: (event: KeyboardEvent) => void;
    /** What is found, under the field while there are words. On the phone it stands above it. */
    below: Snippet;
  };
</script>

<script lang="ts">
  import Icon from '../parts/Icon.svelte';
  import type { Jump } from '../jump/search.svelte';
  import { isForInput } from '../parts/keys';

  type Props = Pick<Finding, 'words' | 'hear'> &
    Partial<Finding> & {
      onfocus?: () => void;
      /** The cursor has gone elsewhere on the page. */
      onblur?: () => void;
      /** It can be left, by the cross and by Escape. */
      onleave?: () => void;
      /** Somebody has asked for it from elsewhere, to write in it at once. */
      isAsked?: boolean;
      /** Where the letters lead. */
      jump?: Jump;
    };
  let {
    words,
    hear,
    press,
    below,
    onfocus,
    onblur,
    onleave,
    isAsked = false,
    jump,
  }: Props = $props();

  let field = $state<HTMLInputElement>();

  export function focus(): void {
    field?.focus();
  }

  $effect(() => {
    if (isAsked) focus();
  });

  function type(typed: string): void {
    jump?.heard();
    hear(typed);
  }

  function empty(): void {
    type('');
    focus();
  }

  /** Not state: whoever takes the field away takes what was handed to it first. */
  let entered: Jump | undefined;

  function enter(): void {
    entered = jump;
    if (entered) entered.isInField = true;
    onfocus?.();
  }

  function leave(): void {
    // She only looks at another window.
    if (!document.hasFocus()) return;
    if (entered) entered.isInField = false;
    entered = undefined;
    onblur?.();
  }

  // Firefox and WebKit don't tell when it goes with the cursor in it.
  $effect(() => () => {
    if (entered) entered.isInField = false;
  });

  function hearKey(event: KeyboardEvent): void {
    press?.(event);
    if (event.key !== 'Escape' || !onleave || isForInput(event)) return;
    event.preventDefault();
    onleave();
  }
</script>

<search>
  <label class={{ leavable: onleave }}>
    <Icon name="search" size={17} />
    <input
      bind:this={field}
      bind:value={() => words, type}
      onfocus={enter}
      onblur={leave}
      onkeydown={hearKey}
      aria-label="Search"
      placeholder="Search"
      autocomplete="off"
      spellcheck="false"
    />
    {#if !(onleave || (press && words))}<kbd>/</kbd>{/if}
  </label>
  {#if onleave}
    <button type="button" class="leave" aria-label="Stop searching" onclick={onleave}>
      <Icon name="close" size={14} />
    </button>
  {:else if press && words}
    <button type="button" aria-label="Empty the search" onclick={empty}>
      <Icon name="close" size={14} />
    </button>
  {/if}
  {#if below && words}<div class="below">{@render below()}</div>{/if}
</search>

<style>
  search {
    position: relative;
    flex: none;
    margin-bottom: 12px;
  }

  label {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 11px;
    height: 34px;
    padding: 0 20px 0 10px;
    border-radius: 9px;
    background: var(--field);
    box-shadow: var(--lift);
    color: var(--text-3);
    cursor: text;

    &:focus-within {
      box-shadow: inset 0 0 0 1px var(--text-3);
    }
  }

  input {
    flex: 1;
    min-width: 0;
    outline: 0;
    color: var(--text-1);
  }

  input::placeholder {
    color: var(--text-3);
    opacity: 1;
  }

  kbd {
    font: inherit;
    font-size: 12px;
    font-weight: 500;
  }

  label:focus-within kbd {
    opacity: 0;
  }

  button {
    position: absolute;
    top: 4px;
    right: 13px;
    z-index: 2;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 8px;
    color: var(--text-3);

    &:hover {
      background: var(--on);
      color: var(--text-1);
    }
  }

  .leave {
    right: 5px;
  }

  label.leavable {
    padding-right: 34px;
  }

  .below {
    position: absolute;
    inset: 0 0 auto;
    z-index: 1;
    padding: 39px 5px 5px;
    border-radius: 9px;
    background: var(--field);
    box-shadow:
      0 0 0 1px var(--edge-strong),
      0 10px 30px #0004;

    /* Nobody knows what is found. */
    &:empty {
      display: none;
    }
  }

  :global([data-width='phone']) {
    search {
      display: flex;
      flex-direction: column;
    }

    .below {
      position: static;
      order: -1;
      margin-bottom: 7px;
      padding: 0;
      background: none;
      box-shadow: none;
    }

    label {
      height: 44px;
      font-size: 16px;
    }

    kbd {
      display: none;
    }

    button {
      inset: auto 8px 4px auto;
      width: 36px;
      height: 36px;
    }
  }
</style>
