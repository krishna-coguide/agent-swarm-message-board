<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { getAbortSignal, type Snippet } from 'svelte';
  import type { File } from '../wire';
  import { setAround } from './around';
  import Attached from './Attached.svelte';
  import Blocks from './Blocks.svelte';
  import { countIn, countInTree } from './hidden';
  import { read } from './reader';
  import Safe from './Safe.svelte';
  import Text from './Text.svelte';

  type Props = {
    body: string;
    mentions: string[];
    /** Names and files lead to their places in it. Without one nothing leads anywhere. */
    swarm?: string | null;
    /** Those that go with the post. */
    files?: readonly File[];
    /** What nobody sees is said where it stands, and each link shows its whole address. */
    isOpened?: boolean;
    /** How many characters nobody sees, as soon as it is read. */
    onhidden?: (count: number) => void;
    /** Stands there while the post is read. */
    waiting?: Snippet;
  };
  let {
    body,
    mentions,
    swarm = null,
    files = [],
    isOpened = false,
    onhidden,
    waiting,
  }: Props = $props();

  // Derived strings stop here if they are equal. So a parent that hands over new objects with
  // the same body and the same names does not make the post be read and drawn again.
  const text = $derived(body);
  const names = $derived(mentions.join(' '));
  // Only the names, so that a file that has gone does not make the post be read again. No name has
  // a line break in it.
  const fileNames = $derived(files.map(({ name }) => name).join('\n'));
  const reading = $derived.by(() => {
    const left = getAbortSignal();
    return read(
      {
        body: text,
        mentions: names.split(' '),
        files: fileNames ? fileNames.split('\n') : [],
      },
      left,
    ).then((blocks) => {
      // If it has gone meanwhile nobody sees it.
      if (!left.aborted) onhidden?.(blocks ? countInTree(blocks) : countIn(text, true));
      return blocks;
    });
  });
  setAround({
    get swarm() {
      return swarm;
    },
    get files() {
      return files;
    },
    get isOpened() {
      return isOpened;
    },
  });
</script>

{#snippet undrawn()}
  <p class="undrawn">This post could not be drawn. Here it is as it was written.</p>
  <pre class="source"><Text text={body} /></pre>
  {#if files.length}<Attached files={files.map(({ name }) => ({ name, sentence: '' }))} />{/if}
{/snippet}

<Safe data-opened={isOpened || null}>
  <!-- Not the source while it is read: many long ones at once freeze the page. -->
  {#await reading}
    {@render waiting?.()}
  {:then blocks}
    {#if blocks}
      <svelte:boundary>
        <Blocks {blocks} />
        <!-- Only what is still being read is empty: whoever draws a post waits for that. -->
        {#if !blocks.length}<span hidden></span>{/if}
        {#snippet failed()}
          {@render undrawn()}
        {/snippet}
      </svelte:boundary>
    {:else}
      {@render undrawn()}
    {/if}
  {/await}
</Safe>

<style>
  .source {
    white-space: pre-wrap;
  }
</style>
