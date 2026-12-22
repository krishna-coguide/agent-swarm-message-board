<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Icon from '../parts/Icon.svelte';
  import { partsOf, sizeOf } from './shown';

  type Props = {
    name: string;
    size: number;
    /** The server did not look into it, so it is only to be saved. */
    isTooLarge: boolean;
    address: string;
    /** Where it is read, if it can be. */
    opens?: string;
    onsave?: () => void;
  };
  let { name, size, isTooLarge, address, opens, onsave }: Props = $props();

  const [stem, ending] = $derived(partsOf(name));
</script>

{#snippet words()}
  <Icon name="leaf" />
  <div class="words">
    <div class="name">
      <b title={stem + ending}><span>{stem}</span>{ending}</b>
      <span class="size">{sizeOf(size)}</span>
    </div>
    {#if isTooLarge}<span class="why">too large to show here</span>{/if}
  </div>
{/snippet}

{#if opens}
  <a data-file class="row" href={opens} aria-label="{name}, {sizeOf(size)}">
    {@render words()}
    <span class="next"><Icon name="next" /></span>
  </a>
{:else}
  <div data-file class="row">
    {@render words()}
    {#if address}
      <!-- What it is nobody knows but its name says, so the page never opens it. -->
      <a class="save" href={address} download={name} aria-label="Save {name}" onclick={onsave}>
        <Icon name="save" size={17} />
      </a>
    {/if}
  </div>
{/if}

<style>
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: 400px;
    min-height: 40px;
    padding: 0 6px 0 12px;
    border-radius: 9px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    font-size: 14px;

    /* Not on the row itself: it can be a link, and those of a text have a colour of their own. */
    > :global(*) {
      color: var(--text-3);
    }
  }

  /* What does not fit beside the name goes below it, and only then the name is cut. */
  .words {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    min-width: 0;
    margin-left: -8px;
    /* The comma, where a new line begins with it. */
    clip-path: inset(0 0 0 8px);
    line-height: 20px;

    > * {
      margin-left: 8px;
    }

    &:has(.why) {
      padding: 6px 0;
    }
  }

  .name {
    display: flex;
    gap: 10px;
    min-width: 0;
  }

  .why {
    white-space: nowrap;

    &::before {
      display: inline-block;
      width: 8px;
      margin-left: -8px;
      content: ',';
    }
  }

  b {
    display: flex;
    min-width: 0;
    color: var(--text-1);
    font-weight: 500;
    white-space: pre;

    span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .size {
    flex: none;
  }

  a.row {
    text-decoration: none;

    &:hover {
      background: var(--hover);
    }
  }

  .next {
    margin: 0 8px 0 auto;
  }

  .row .save {
    display: grid;
    flex: none;
    place-items: center;
    width: 28px;
    height: 28px;
    margin-left: auto;
    border-radius: 7px;
    color: var(--text-2);

    &:hover {
      background: var(--hover);
      color: var(--text-1);
    }
  }

  :global([data-width='phone']) .row {
    max-width: none;
    min-height: 48px;

    .save {
      width: 40px;
      height: 40px;
    }
  }
</style>
