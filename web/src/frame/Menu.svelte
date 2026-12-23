<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { chooseLook, chosenLook, type Look, LOOKS } from '../look/look';
  import Credit from '../parts/Credit.svelte';
  import { onlyFirst } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import type { SigningOut } from '../signOut';
  import type { Renewing } from '../door/renewal';
  import NewPassword from './NewPassword.svelte';
  import SignOut from './SignOut.svelte';
  import Ways, { letInto } from './Ways.svelte';

  type Props = {
    me: string;
    signOut: SigningOut;
    /** Null where she is in no single swarm. */
    renewing: Renewing | null;
    onkeys: () => void;
  };
  let { me, signOut, renewing, onkeys }: Props = $props();

  const id = $props.id();
  let chosen = $state(chosenLook());
  let closings = $state(0);
  let menu = $state<HTMLElement>();
  let gear = $state<HTMLElement>();
  let ways = $state<Ways>();

  function choose(look: Look): void {
    chooseLook(look);
    chosen = look;
  }

  function showKeys({ detail }: MouseEvent): void {
    menu?.hidePopover();
    // Or it would take Space, which scrolls by what is shown then. With the keyboard she goes on from it.
    if (detail > 0) gear?.blur();
    onkeys();
  }

  function letOthersIn(): void {
    // Closed first, so that the gear has the focus again when the ways in are closed.
    menu?.hidePopover();
    ways?.open();
  }
</script>

<button class="open" popovertarget={id} aria-label="Settings" bind:this={gear} onclick={onlyFirst}>
  <Icon name="gear" size={18} />
</button>
<div
  {id}
  class="menu"
  popover
  bind:this={menu}
  ontoggle={({ newState }) => newState === 'closed' && (closings += 1)}
>
  <div class="roll">
    <button onclick={letOthersIn}><Icon name="invite" />{letInto(signOut)}</button>
    <hr />
    {#each LOOKS as { look, name, icon } (name)}
      <button aria-pressed={look === chosen} onclick={() => choose(look)}>
        <Icon name={icon} />{name}{#if look === chosen}<Icon name="check" />{/if}
      </button>
    {/each}
    <hr />
    <button onclick={showKeys}><Icon name="keyboard" />Keys<kbd>?</kbd></button>
    <!-- Asked anew each time. -->
    {#key closings}
      {#if renewing && signOut.swarms[0]}
        <NewPassword {me} swarm={signOut.swarms[0]} isSeveral={signOut.isSeveral} {renewing} />
      {/if}
      <SignOut {me} {signOut} />
    {/key}
    <hr />
    <div class="credit"><Credit isInMenu /></div>
  </div>
</div>
<Ways bind:this={ways} {signOut} />

<style>
  .open {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    margin: 0 9px 0 auto;
    border-radius: 8px;
    color: var(--text-3);
  }

  .open:hover {
    background: var(--on);
    color: var(--text-1);
  }

  .menu {
    position: fixed;
    inset: auto auto 54px 12px;
    width: 228px;
    padding: 0;
    border: 0;
    border-radius: 11px;
    background: var(--field);
    box-shadow:
      0 0 0 1px var(--edge-strong),
      0 10px 30px #0004;
    color: var(--text-1);
  }

  /* A low window scrolls it, and where it goes on it fades. */
  .roll {
    max-height: calc(100vh - 62px);
    overflow: hidden auto;
    padding: 5px;
    /* A question that comes into sight stands clear of the soft edge. */
    scroll-padding: 24px 0;
    scrollbar-width: none;
    mask-image: linear-gradient(
      transparent,
      #000 var(--menu-before),
      #000 calc(100% - var(--menu-after)),
      transparent
    );
    /* With a time, or the build writes 0s, and it stands at its end from the start. */
    animation:
      before 1s linear both,
      after 1s linear both;
    animation-timeline: scroll(self block);
    animation-range:
      0 24px,
      calc(100% - 24px) 100%;

    > :global(button) {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      min-height: 32px;
      padding: 0 10px;
      border-radius: 7px;
      font-weight: 500;
      text-align: left;
      overflow-wrap: anywhere;
    }

    > :global(button > svg:first-child) {
      color: var(--text-3);
    }

    /* The tick. */
    > :global(button > svg + svg) {
      margin-left: auto;
    }

    > :global(button:hover) {
      background: var(--on);
    }

    hr {
      height: 1px;
      margin: 5px 10px;
      border: 0;
      background: var(--edge-strong);
    }
  }

  @property --menu-before {
    syntax: '<length>';
    inherits: false;
    initial-value: 0px;
  }

  @property --menu-after {
    syntax: '<length>';
    inherits: false;
    initial-value: 0px;
  }

  @keyframes before {
    to {
      --menu-before: 24px;
    }
  }

  @keyframes after {
    from {
      --menu-after: 24px;
    }
  }

  .credit {
    padding: 4px 10px 5px;
  }

  kbd {
    margin-left: auto;
    min-width: 22px;
    padding: 0 6px;
    border-radius: 5px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-2);
    font: inherit;
    font-size: 12px;
    text-align: center;
  }
</style>
