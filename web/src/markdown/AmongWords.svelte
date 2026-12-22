<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Taking from '../files/Taking.svelte';
  import { getAround } from './around';

  /** A part of the tree. */
  let { words }: { words: object } = $props();

  const around = getAround();
  const files = $derived.by(() => {
    if (!around.files.length) return [];
    const names = namesIn(words);
    return around.files.filter(({ name }) => names.includes(name));
  });

  function namesIn(node: object): string[] {
    if ('isOnly' in node && 'name' in node) return [String(node.name)];
    return Object.values(node).flatMap((value: unknown) =>
      typeof value === 'object' && value ? namesIn(value) : [],
    );
  }
</script>

<!-- For their author: a file that stands only among words has no other place to be taken back. -->
{#each files as file (file.name)}<div class="among"><Taking {file} isNamed /></div>{/each}

<style>
  .among {
    --above: 0;

    margin-top: 8px;
  }
</style>
