<script lang="ts">
  import Inlines from './Inlines.svelte';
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
  {:else if inline.kind === 'long'}
    <span class="long"><Text text={inline.text} /></span>
  {:else if inline.kind === 'code'}
    <code>{inline.text}</code>
  {:else if inline.kind === 'mention'}
    <span class="mention">@{inline.name}</span>
  {:else if inline.kind === 'break'}
    <br />
  {:else if inline.kind === 'link'}
    <a href={inline.address} title={inline.address} rel="noopener noreferrer">
      <Inlines inlines={inline.children} /> <span class="site">({inline.site})</span>
    </a>
    {#if inline.title}
      <span class="title">"{inline.title}"</span>
    {/if}
  {:else}
    <svelte:element this={inline.kind}><Inlines inlines={inline.children} /></svelte:element>
  {/if}
{/each}

<style>
  .long {
    white-space: pre-wrap;
  }

  /* A paragraph of its own: characters before it that turn the direction of writing cannot
     turn the site's name. An isolating element does not hold against 125 of them. */
  .site {
    display: inline-block;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
</style>
