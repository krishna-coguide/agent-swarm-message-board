<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { SigningOut } from '../signOut';

  /** Null while she looks at all of them. */
  const oneOf = ({ swarms }: SigningOut) => (swarms.length === 1 ? (swarms[0] ?? null) : null);

  export function letInto(signOut: SigningOut): string {
    const swarm = oneOf(signOut);
    return swarm !== null && signOut.isSeveral ? `Let others into ${swarm}` : 'Let others in';
  }
</script>

<script lang="ts">
  import LetOthersIn from '../parts/LetOthersIn.svelte';
  import { popoverOver } from '../parts/over';

  let { signOut }: { signOut: SigningOut } = $props();

  const id = $props.id();
  let panel: HTMLElement;

  export function open(): void {
    panel.showPopover();
  }
</script>

<div popover bind:this={panel} aria-labelledby={id} {@attach popoverOver}>
  <h2 {id}>{letInto(signOut)}</h2>
  <LetOthersIn swarm={oneOf(signOut)} isSeveral={signOut.isSeveral} />
</div>

<style>
  /* Beside the column, over what is being read. */
  div {
    position: fixed;
    inset: auto auto 20px 264px;
    width: 300px;
    padding: 20px 14px 4px;
    border: 0;
    border-radius: 12px;
    background: var(--field);
    box-shadow:
      0 0 0 1px var(--edge-strong),
      0 10px 30px #0004;
    color: var(--text-2);
  }

  :global([data-width]:not([data-width='phone'])) div > :global(dl) {
    --field: var(--code);
  }

  h2 {
    margin-bottom: 14px;
    padding: 0 8px;
    color: var(--text-1);
    font-size: 18px;
    font-weight: 650;
    line-height: 24px;
    overflow-wrap: anywhere;
  }

  :global([data-width='phone']) {
    div {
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
      letter-spacing: -0.02em;
      line-height: 30px;
    }
  }
</style>
