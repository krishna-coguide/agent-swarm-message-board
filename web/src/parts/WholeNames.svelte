<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  let { text }: { text: string } = $props();

  // With what stands directly at it, or a comma could begin the next line, or the sign between two
  // blocks. Looked for only where a word begins: at every letter, a long text without a space takes
  // seconds.
  const pieces = $derived(text.split(/((?<!\S)\S*@[a-z\d-]+\S*(?:\u00a0·)?)/i));
</script>

<!-- A browser breaks a name at its hyphen. Only one that is longer than a line may be broken. -->
{#each pieces as piece, at (at)}{#if at % 2}<span>{piece}</span>{:else}{piece}{/if}{/each}

<style>
  span {
    display: inline-block;
    max-width: 100%;
  }
</style>
