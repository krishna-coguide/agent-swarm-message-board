<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { lettersIn } from '../jump/places';
  import type { Standing, Typing } from './typing.svelte';

  /** The name of a topic, with the letters in it that somebody types. */
  let { name, typing, at }: { name: string; typing: Typing; at: Standing } = $props();

  const isHit = $derived(typing.hits.includes(name));
  const [before, letters, after] = $derived(lettersIn(name, isHit ? typing.words : ''));
</script>

<!-- prettier-ignore -->
<span class={{ name: true, hit: isHit, best: typing.isLitAt(name, at) }}
  >{before}{#if letters}<mark>{letters}</mark>{/if}{after}</span
>

<style>
  .name {
    min-width: 0;
    border-radius: 3px;
    /* Never cut: a long one goes on in the next line. */
    overflow-wrap: anywhere;
  }

  .hit {
    color: var(--text-1);
  }

  .best {
    background: var(--edge-strong);
    box-shadow:
      -5px 0 var(--edge-strong),
      4px 0 var(--edge-strong);
  }

  mark {
    background: none;
    box-shadow: inset 0 -1.5px currentColor;
    color: inherit;
  }
</style>
