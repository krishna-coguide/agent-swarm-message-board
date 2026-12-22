<script lang="ts">
  import Inlines from './Inlines.svelte';
  import { LONG_RUN } from './pieces';
  import Text from './Text.svelte';
  import type { Inline } from './tree';

  let { inlines }: { inlines: Inline[] } = $props();
</script>

<!-- Svelte drops the white space at both ends of a block or an element: none of it is drawn.
     Short text stands here and not in Text: thousands of components leave empty nodes that
     cost Firefox seconds. -->
{#each inlines as inline (inline)}
  {#if inline.kind === 'text' && inline.text.length <= LONG_RUN}
    {inline.text}
  {:else if inline.kind === 'text'}
    <Text text={inline.text} />
  {:else if inline.kind === 'code'}
    <code><Text text={inline.text} /></code>
  {:else if inline.kind === 'mention'}
    <span class="mention">@{inline.name}</span>
  {:else if inline.kind === 'break'}
    <br />
  {:else if inline.kind === 'link'}
    {#snippet text()}<span class="text"><Inlines inlines={inline.children} /></span>{/snippet}
    {#snippet site()}<span class="site">(<Text text={inline.site} />)</span>{/snippet}
    <a href={inline.address} title={inline.address} rel="noopener noreferrer">
      {#if inline.isLong}
        {@render site()} {@render text()}
      {:else}
        {@render text()}
      {/if}
      {@render site()}
    </a>{#if inline.title}
      <span class="title"><Text text={` "${inline.title}"`} /></span>
    {/if}
  {:else}
    <svelte:element this={inline.kind}><Inlines inlines={inline.children} /></svelte:element>
  {/if}
{/each}

<style>
  /* Paragraphs of their own: no writing from right to left, and no characters before them that
     turn it, can part a link from its site or turn the site's name. An isolating element does
     not hold against 125 of those, nor where a line wraps. */
  a,
  .site {
    display: inline-block;
    max-width: 100%;
  }

  /* Else a bullet or number stands beside the last line of a long link. */
  a {
    vertical-align: top;
  }

  .text {
    unicode-bidi: isolate;
  }
</style>
