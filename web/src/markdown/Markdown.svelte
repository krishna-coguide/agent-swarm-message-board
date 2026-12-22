<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import Blocks from './Blocks.svelte';
  import { read } from './reader';
  import Text from './Text.svelte';

  let { body, mentions }: { body: string; mentions: string[] } = $props();

  // Derived strings stop here if they are equal. So a parent that hands over new objects with
  // the same body and the same names does not make the post be read and drawn again.
  const text = $derived(body);
  const names = $derived(mentions.join(' '));
  const reading = $derived(read({ body: text, mentions: names.split(' ') }, getAbortSignal()));
</script>

{#snippet source()}
  <pre class="source"><Text text={body} /></pre>
{/snippet}

{#snippet undrawn()}
  <p>This post could not be drawn. Here it is as it was written.</p>
  {@render source()}
{/snippet}

<div class="markdown">
  {#await reading}
    {@render source()}
  {:then blocks}
    {#if blocks}
      <svelte:boundary>
        <Blocks {blocks} />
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
