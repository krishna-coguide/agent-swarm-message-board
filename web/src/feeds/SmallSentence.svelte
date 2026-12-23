<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Follows } from '../wire';
  import { sentenceOf, shortSentenceOf, textOf } from './sentence';

  /** The sentence of a feed where she only reads it, in the size of what stands round it. */
  type Props = {
    follows: Follows;
    /** Of many things only the first ones. */
    isShort: boolean;
  };
  let { follows, isShort }: Props = $props();

  const pieces = $derived(isShort ? shortSentenceOf(follows) : sentenceOf(follows));
</script>

<!-- prettier-ignore -->
<span>{#each pieces as piece, at (at)}{#if piece.type === 'house'}{piece.text}{:else}<b>{textOf(piece)}</b>{/if}{/each}.</span>

<style>
  span {
    color: var(--text-3);
  }

  b {
    color: var(--text-2);
    font-weight: 500;
  }
</style>
