<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = {
    /** An address that leads nowhere, as it was typed. */
    address?: string;
    /** There is such a place, but not this post in it. */
    post?: number;
    /** A name that nobody has. */
    nobody?: string;
    /** The page could not be drawn. This has become of her words, if anything is known of them. */
    broken?: string;
    children?: Snippet;
  };
  let { address = '', post, nobody, broken, children }: Props = $props();

  /** Every second piece is what may be wrong in it: the swarm, and the number. */
  const pieces = $derived(address.split(/((?<=\/s\/)[^/]+|(?<=[?&]item=)\d+)/));
</script>

<div role={broken === undefined ? undefined : 'alert'}>
  {#if nobody}
    <h1 tabindex="-1">Nobody has the name {nobody}</h1>
  {:else if broken !== undefined}
    <h1 tabindex="-1">Something went wrong here</h1>
    {#if broken}<p>{broken}</p>{/if}
  {:else if post === undefined}
    <h1 tabindex="-1">Nothing at this address</h1>
    <p>{address}</p>
  {:else}
    <h1 tabindex="-1">There is no post {post}</h1>
    <p>Check the swarm and the number in the link</p>
    <p class="quiet">
      {#each pieces as piece, index (index)}{#if index % 2}<b>{piece}</b>{:else}{piece}{/if}{/each}
    </p>
  {/if}
  {@render children?.()}
</div>

<style>
  div {
    display: grid;
    flex: 1;
    align-content: center;
    justify-items: center;
    overflow: auto;
    /* A little above the middle, where one looks first. */
    padding: 36px 40px 110px;
    text-align: center;
  }

  h1 {
    outline: 0;
    margin-bottom: 8px;
    color: var(--text-1);
    font-size: 26px;
    font-weight: 650;
    letter-spacing: -0.016em;
    line-height: 33px;
  }

  h1:last-child {
    margin: 0;
    overflow-wrap: anywhere;
  }

  p {
    color: var(--text-2);
    font-size: 15px;
    line-height: 24px;
    overflow-wrap: anywhere;
  }

  .quiet {
    color: var(--text-3);
  }

  b {
    color: var(--text-1);
    font-weight: 500;
  }

  :global([data-width='phone']) {
    div {
      padding: 5px 18px 110px;
    }

    h1 {
      font-size: 22px;
      line-height: 30px;
    }
  }
</style>
