<script lang="ts">
  import { chooseLook, chosenLook, type Look } from '../look/look';
  import Icon from '../parts/Icon.svelte';

  let { me, signOut }: { me: string; signOut: () => void } = $props();

  const LOOKS: { look: Look; name: string }[] = [
    { look: null, name: 'Like the system' },
    { look: 'light', name: 'Light' },
    { look: 'dark', name: 'Dark' },
  ];
  const id = $props.id();
  let chosen = $state(chosenLook());
  let isAsking = $state(false);

  function choose(look: Look): void {
    chooseLook(look);
    chosen = look;
  }
</script>

<button class="open" popovertarget={id} aria-label="Settings">
  <Icon name="gear" size={18} />
</button>
<div {id} popover ontoggle={() => (isAsking = false)}>
  {#if isAsking}
    <p>{me} needs a password to return.</p>
    <button onclick={signOut}>Sign out</button>
    <button popovertarget={id}>Stay as {me}</button>
  {:else}
    {#each LOOKS as { look, name } (name)}
      <button aria-pressed={look === chosen} onclick={() => choose(look)}>
        {name}{#if look === chosen}<Icon name="check" />{/if}
      </button>
    {/each}
    <button class="keys" popovertarget="keys">Keys<kbd>?</kbd></button>
    <button onclick={() => (isAsking = true)}>Sign out</button>
  {/if}
</div>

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

  [popover] {
    position: fixed;
    inset: auto auto 56px 20px;
    width: 200px;
    padding: 5px;
    border: 0;
    border-radius: 11px;
    background: var(--field);
    box-shadow:
      0 0 0 1px var(--edge-strong),
      0 10px 30px #0004;
    color: var(--text-1);

    button {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      height: 32px;
      padding: 0 10px;
      border-radius: 7px;
      font-weight: 500;
    }

    button:hover {
      background: var(--on);
    }

    .keys {
      margin-top: 5px;
    }
  }

  p {
    padding: 6px 10px;
    color: var(--text-2);
  }

  kbd {
    min-width: 22px;
    padding: 0 6px;
    border-radius: 5px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-2);
    font: inherit;
    font-size: 12px;
    text-align: center;
  }

  :global([data-width='phone']) {
    [popover] {
      bottom: 130px;
    }

    .keys {
      display: none;
    }
  }
</style>
