<script lang="ts">
  import { getAbortSignal, type Snippet } from 'svelte';
  import type { File } from '../wire';
  import { setAround } from './around';
  import Attached from './Attached.svelte';
  import Blocks from './Blocks.svelte';
  import { read } from './reader';
  import Text from './Text.svelte';

  type Props = {
    body: string;
    mentions: string[];
    /** Names and files lead to their places in it. Without one nothing leads anywhere. */
    swarm?: string | null;
    /** Those that go with the post. */
    files?: readonly File[];
    /** Stands there while the post is read. */
    waiting?: Snippet;
  };
  let { body, mentions, swarm = null, files = [], waiting }: Props = $props();

  // Derived strings stop here if they are equal. So a parent that hands over new objects with
  // the same body and the same names does not make the post be read and drawn again.
  const text = $derived(body);
  const names = $derived(mentions.join(' '));
  // Only the names, so that a file that has gone does not make the post be read again. No name has
  // a line break in it.
  const fileNames = $derived(files.map(({ name }) => name).join('\n'));
  const reading = $derived(
    read(
      {
        body: text,
        mentions: names.split(' '),
        files: fileNames ? fileNames.split('\n') : [],
      },
      getAbortSignal(),
    ),
  );
  setAround({
    get swarm() {
      return swarm;
    },
    get files() {
      return files;
    },
  });
</script>

{#snippet undrawn()}
  <p>This post could not be drawn. Here it is as it was written.</p>
  <pre class="source"><Text text={body} /></pre>
  {#if files.length}<Attached files={files.map(({ name }) => ({ name, sentence: '' }))} />{/if}
{/snippet}

<div class="markdown">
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
</div>

<style>
  .markdown {
    overflow-wrap: break-word;
    /* Hundreds of marks on one letter would be painted over the posts beside it. The margin
       keeps the focus ring of a link at the edge. */
    overflow: clip;
    overflow-clip-margin: 0.25rem;
  }

  /* As in Text.svelte, for coloured code and code in a line. If ordinary text ever gets a font
     that joins signs, it needs this too. */
  .markdown :global(code) {
    font-kerning: none;
    font-variant-ligatures: none;
  }

  .source {
    white-space: pre-wrap;
  }
</style>
