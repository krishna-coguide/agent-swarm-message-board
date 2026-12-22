<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Icon from '../parts/Icon.svelte';

  let { onfiles }: { onfiles: (chosen: File[]) => void } = $props();

  let input = $state<HTMLInputElement>();
</script>

<!-- The caret stays in the text: there the file goes. -->
<button
  type="button"
  data-part="leaves"
  onmousedown={(event) => event.preventDefault()}
  onclick={() => input?.click()}
>
  <Icon name="plus" size={15} />File
</button>
<input
  bind:this={input}
  type="file"
  multiple
  hidden
  onchange={({ currentTarget }) => {
    onfiles([...(currentTarget.files ?? [])]);
    // Or the same one could not be chosen a second time.
    currentTarget.value = '';
  }}
/>

<style>
  button {
    display: flex;
    align-items: center;
    gap: 5px;

    &:hover {
      color: var(--text-1);
    }
  }
</style>
