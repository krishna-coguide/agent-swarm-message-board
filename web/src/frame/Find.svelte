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
  import { onDestroy, onMount, tick } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { on } from 'svelte/events';
  import Icon from '../parts/Icon.svelte';
  import Finished from '../jump/Finished.svelte';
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
      isPhone?: boolean;
      /** What is found stands in a list at the field. Else it is a field like any other. */
      hasRows?: boolean;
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
    isPhone = false,
    hasRows = true,
  }: Props = $props();

  let field = $state<HTMLInputElement>();
  /** Then the field says where Enter goes, and its keys go through the rows. */
  const list = $derived(jump?.list ?? null);
  const drawn = $derived(hasRows ? list : null);
  let stood = false;
  /** While what the new letters find is on its way, what stood there stays. */
  const isOpen = $derived.by(() => {
    if (!drawn || words === '') stood = false;
    else if (drawn.members !== null) stood = drawn.rows.length > 0;
    else if (drawn.places.length > 0) stood = true;
    return stood;
  });
  const lit = $derived(jump?.lit ?? null);
  /** The cross takes her words, and the field stays. */
  const empties = $derived(!onleave && (press || isPhone));

  export function focus(): void {
    field?.focus();
  }

  $effect(() => {
    if (isAsked) focus();
  });

  function type(typed: string): void {
    jump?.heard(typed);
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
    // Firefox would leave it rolled to where the caret was.
    if (field) field.scrollLeft = 0;
    if (entered) entered.isInField = false;
    entered = undefined;
    onblur?.();
  }

  // Firefox and WebKit don't tell when it goes with the cursor in it.
  onDestroy(() => {
    if (entered) entered.isInField = false;
  });

  /** At the end of her word. On the phone the keyboard would come up over what she comes back to. */
  async function returnCaret(): Promise<void> {
    await tick();
    if (isPhone || !field || !jump?.takesCaret()) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }
  // The page is made anew if she was in another swarm.
  onMount(returnCaret);

  /** A second press on the cross, which has gone, lies beside the words, and an empty field without the caret
   * can go. */
  const keepsCaret: Attachment<HTMLElement> = (around) =>
    on(around, 'mousedown', (event) => {
      if (event.target !== field && document.activeElement === field) event.preventDefault();
    });

  function send(event: SubmitEvent): void {
    // Or the page would be loaded anew.
    event.preventDefault();
    if (list && words) jump?.enter();
    // Or its keyboard may stay over the list. Not tried on a phone.
    else if (isPhone) field?.blur();
  }

  function hearKey(event: KeyboardEvent): void {
    press?.(event);
    jump?.press(event);
    if (event.key !== 'Escape' || !onleave || isForInput(event)) return;
    event.preventDefault();
    onleave();
  }
</script>

<svelte:window onpopstate={returnCaret} />

<search>
  <!-- Round the field alone: a button in a form takes the caret out of a reply. -->
  <form onsubmit={send}>
    <label class={{ leavable: onleave, empties, filled: words }} {@attach keepsCaret}>
      <Icon name="search" size={17} />
      <Finished typed={words} name={lit && 'name' in lit ? lit.name : null}>
        <input
          bind:this={field}
          bind:value={() => words, type}
          onfocus={enter}
          onblur={leave}
          onkeydown={hearKey}
          role={drawn ? 'combobox' : undefined}
          aria-label="Search"
          aria-expanded={drawn && isOpen}
          aria-controls={isOpen ? drawn?.id : undefined}
          aria-activedescendant={drawn ? jump?.litId : undefined}
          placeholder="Search"
          autocomplete="off"
          autocapitalize="off"
          enterkeyhint={list ? 'go' : undefined}
          spellcheck="false"
        />
      </Finished>
      {#if lit}
        <span class="sign"><Icon name="enter" size={15} /></span>
      {:else if !(onleave || (empties && words))}
        <kbd>/</kbd>
      {/if}
    </label>
  </form>
  {#if onleave}
    <button type="button" class="leave" aria-label="Stop searching" onclick={onleave}>
      <Icon name="close" size={14} />
    </button>
  {:else if empties && words}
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

  input:not(:focus) {
    text-overflow: ellipsis;
  }

  input::placeholder {
    color: var(--text-3);
    opacity: 1;
  }

  /* Beside the word it would take its room at rest. */
  kbd {
    position: absolute;
    right: 20px;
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

  /* Left of the cross, if there is one. */
  .sign {
    position: absolute;
    right: 11px;
    color: var(--text-2);
  }

  .leavable .sign {
    right: 36px;
  }

  .empties .sign {
    right: 44px;
  }

  /* With room for the sign and the cross before they are there: a field that gets narrower leaves the caret out
   * of sight. */
  label:is(:focus-within, .filled) {
    padding-right: 37px;
  }

  label.empties:is(:focus-within, .filled) {
    padding-right: 70px;
  }

  label.leavable {
    padding-right: 62px;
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
      padding-right: 20px;
      font-size: 16px;

      &:is(.leavable, .empties:is(:focus-within, .filled)) {
        padding-right: 48px;
      }
    }

    /* Its keyboard says where Enter goes. */
    :is(kbd, .sign) {
      display: none;
    }

    button {
      inset: auto 4px 0 auto;
      width: 44px;
      height: 44px;
    }
  }
</style>
