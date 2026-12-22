<script lang="ts">
  import { chooseLook, chosenLook, type Look, LOOKS } from '../look/look';
  import Credit from '../parts/Credit.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { SigningOut } from '../signOut';
  import type { Renewing } from '../door/renewal';
  import NewPassword from './NewPassword.svelte';
  import SignOut from './SignOut.svelte';
  import Ways, { letInto } from './Ways.svelte';

  type Props = {
    me: string;
    signOut: SigningOut;
    renewing: Renewing;
    onkeys: () => void;
  };
  let { me, signOut, renewing, onkeys }: Props = $props();

  const id = $props.id();
  let chosen = $state(chosenLook());
  let closings = $state(0);
  let menu = $state<HTMLElement>();
  let ways = $state<Ways>();

  function choose(look: Look): void {
    chooseLook(look);
    chosen = look;
  }

  function showKeys(): void {
    menu?.hidePopover();
    onkeys();
  }

  function letOthersIn(): void {
    // Closed first, so that the gear has the focus again when the ways in are closed.
    menu?.hidePopover();
    ways?.open();
  }
</script>

<button class="open" popovertarget={id} aria-label="Settings">
  <Icon name="gear" size={18} />
</button>
<div
  {id}
  class="menu"
  popover
  bind:this={menu}
  ontoggle={({ newState }) => newState === 'closed' && (closings += 1)}
>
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
    {#if signOut.swarms.length === 1 && signOut.swarms[0]}
      <NewPassword {me} swarm={signOut.swarms[0]} isSeveral={signOut.isSeveral} {renewing} />
    {/if}
    <SignOut {me} {signOut} />
  {/key}
  <hr />
  <div class="credit"><Credit isInMenu /></div>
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
    /* A low window scrolls it. */
    max-height: calc(100vh - 62px);
    padding: 5px;
    border: 0;
    border-radius: 11px;
    background: var(--field);
    box-shadow:
      0 0 0 1px var(--edge-strong),
      0 10px 30px #0004;
    color: var(--text-1);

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
