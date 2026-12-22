<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import Inlines from './Inlines.svelte';
  import Picture from './Picture.svelte';
  import Text from './Text.svelte';
  import type { Inline } from './tree';

  let { inlines }: { inlines: Inline[] } = $props();
</script>

<!-- Svelte drops the white space at both ends of a block or an element: none of it is drawn.
     Short text stands here and not in a component: thousands of them leave empty nodes that
     cost Firefox seconds. -->
{#each inlines as inline (inline)}
  {#if inline.kind === 'text'}
    {inline.text}
  {:else if inline.kind === 'unbroken'}
    <span class="unbroken"><Text text={inline.text} /></span>
  {:else if inline.kind === 'code'}
    <code>{inline.text}</code>
  {:else if inline.kind === 'mention'}
    <span class="mention">
      {#if inline.hasBird}<span class="at" aria-hidden="true">@</span><Bird
          name={inline.name}
          size={18}
        />{:else}@{/if}{inline.name}
    </span>
  {:else if inline.kind === 'break'}
    <br />
  {:else if inline.kind === 'link'}
    {#snippet text()}<span class="text"><Inlines inlines={inline.children} /></span>{/snippet}
    {#snippet site()}<span class="site">({inline.site})</span>{/snippet}
    <a href={inline.address} title={inline.address} rel="noopener noreferrer">
      {#if inline.isLong}
        {@render site()} {@render text()}
      {:else}
        {@render text()}
      {/if}
      {@render site()}
    </a>{#if inline.title}
      <span class="title">{` "${inline.title}"`}</span>
    {/if}
  {:else if inline.kind === 'picture'}
    <Picture picture={inline} />
  {:else}
    <svelte:element this={inline.kind}><Inlines inlines={inline.children} /></svelte:element>
  {/if}
{/each}

<style>
  .unbroken {
    white-space: pre-wrap;
  }

  /* The bird stands for it. It is there for whoever copies the name. */
  .at {
    display: inline-block;
    width: 0;
    opacity: 0;
  }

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
