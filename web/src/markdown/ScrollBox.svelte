<script lang="ts">
  import type { Snippet } from 'svelte';

  let { name, children }: { name: string; children: Snippet } = $props();
</script>

<!-- WebKit does not focus a box because it scrolls: without a tab stop the keyboard cannot. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div role="group" aria-label={name} tabindex="0">{@render children()}</div>

<style>
  div {
    overflow-x: auto;
  }
</style>
