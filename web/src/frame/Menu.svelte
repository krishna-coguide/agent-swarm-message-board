<script lang="ts">
  import { chooseLook, chosenLook, type Look } from '../look/look';
  import Icon from '../parts/Icon.svelte';
  import LetOthersIn from '../parts/LetOthersIn.svelte';

  type Props = {
    swarm: string;
    me: string;
    signOut: () => Promise<boolean>;
    onkeys: () => void;
  };
  let { swarm, me, signOut, onkeys }: Props = $props();

  const LOOKS: { look: Look; name: string }[] = [
    { look: null, name: 'Like the system' },
    { look: 'light', name: 'Light' },
    { look: 'dark', name: 'Dark' },
  ];
  const id = $props.id();
  let chosen = $state(chosenLook());
  let isAsking = $state(false);
  let hasFailed = $state(false);
  let menu = $state<HTMLElement>();
  let ways = $state<HTMLElement>();

  function choose(look: Look): void {
    chooseLook(look);
    chosen = look;
  }

  async function leave(): Promise<void> {
    hasFailed = false;
    hasFailed = !(await signOut());
  }

  function showKeys(): void {
    menu?.hidePopover();
    onkeys();
  }

  function letOthersIn(): void {
    // Closed first, so that the gear has the focus again when the ways in are closed.
    menu?.hidePopover();
    ways?.showPopover();
  }
</script>

<button class="open" popovertarget={id} aria-label="Settings">
  <Icon name="gear" size={18} />
</button>
<div {id} class="menu" popover bind:this={menu} ontoggle={() => (isAsking = hasFailed = false)}>
  {#if isAsking}
    <p role="status">
      {#if hasFailed}
        The server does not answer. {me} is still signed in.
      {:else}
        {me} needs a password to return.
      {/if}
    </p>
    <button onclick={leave}>Sign out</button>
    <button popovertarget={id}>Stay as {me}</button>
  {:else}
    <button onclick={letOthersIn}>Let others in</button>
    <hr />
    {#each LOOKS as { look, name } (name)}
      <button aria-pressed={look === chosen} onclick={() => choose(look)}>
        {name}{#if look === chosen}<Icon name="check" />{/if}
      </button>
    {/each}
    <hr class="keys" />
    <button class="keys" onclick={showKeys}>Keys<kbd>?</kbd></button>
    <button onclick={() => (isAsking = true)}>Sign out</button>
  {/if}
</div>
<div class="ways" popover bind:this={ways} aria-labelledby="{id}-ways">
  <h2 id="{id}-ways">Let others in</h2>
  <LetOthersIn {swarm} />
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
    border: 0;
    background: var(--field);
    box-shadow:
      0 0 0 1px var(--edge-strong),
      0 10px 30px #0004;
    color: var(--text-1);
  }

  .menu {
    inset: auto auto 58px 12px;
    width: 228px;
    padding: 5px;
    border-radius: 11px;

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

    hr {
      height: 1px;
      margin: 5px 10px;
      border: 0;
      background: var(--edge-strong);
    }
  }

  /* Beside the column, over what is being read. */
  .ways {
    inset: auto auto 20px 264px;
    width: 300px;
    padding: 20px 14px 4px;
    border-radius: 12px;
    color: var(--text-2);
  }

  :global([data-width]:not([data-width='phone'])) .ways > :global(dl) {
    --field: var(--code);
  }

  h2 {
    margin-bottom: 14px;
    padding: 0 8px;
    color: var(--text-1);
    font-size: 18px;
    font-weight: 650;
    line-height: 24px;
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
    .menu {
      bottom: 130px;
    }

    .ways {
      inset: auto 0 0;
      width: 100%;
      max-width: none;
      padding: 26px 20px 10px;
      border-radius: 30px 30px 0 0;
      background: var(--ground);
      box-shadow: 0 0 0 1px var(--edge-strong);
    }

    h2 {
      margin-bottom: 18px;
      padding: 0;
      font-size: 24px;
      line-height: 30px;
      letter-spacing: -0.02em;
    }

    .keys {
      display: none;
    }
  }
</style>
