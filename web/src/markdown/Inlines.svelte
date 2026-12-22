<script lang="ts">
  import { getAround } from './around';
  import FileWord from './FileWord.svelte';
  import Formula from './Formula.svelte';
  import Inlines from './Inlines.svelte';
  import Mention from './Mention.svelte';
  import Opened from './Opened.svelte';
  import Text from './Text.svelte';
  import type { Inline } from './tree';

  let { inlines }: { inlines: Inline[] } = $props();

  const around = getAround();
</script>

<!-- Svelte drops the white space at both ends of a block or an element: none of it is drawn.
     Short text stands here and not in a component: thousands of them leave empty nodes that
     cost Firefox seconds. -->
{#each inlines as inline (inline)}
  {#if inline.kind === 'text' && around.isOpened}
    <Opened text={inline.text} />
  {:else if inline.kind === 'text'}
    {inline.text}
  {:else if inline.kind === 'unbroken'}
    <span class="unbroken"><Text text={inline.text} /></span>
  {:else if inline.kind === 'code' && around.isOpened}
    <code><Opened text={inline.text} isExact /></code>
  {:else if inline.kind === 'code'}
    <code>{inline.text}</code>
  {:else if inline.kind === 'formula'}
    <Formula formula={inline} />
  {:else if inline.kind === 'mention'}
    <Mention mention={inline} />
  {:else if inline.kind === 'break'}
    <br />
  {:else if inline.kind === 'link'}
    {#snippet text()}<span class="text"><Inlines inlines={inline.children} /></span>{/snippet}
    {#snippet site()}<span class="site">({inline.site})</span>{/snippet}
    <a href={inline.address} title={inline.address} rel="noopener noreferrer">
      {#if inline.isLong && !around.isOpened}
        {@render site()} {@render text()}
      {:else}
        {@render text()}
      {/if}
      {#if !around.isOpened}{@render site()}{/if}
    </a>{#if around.isOpened}
      {#if inline.hidden}<Opened text={inline.hidden} isExact />{/if}<mark>{inline.address}</mark>
    {/if}{#if inline.title}
      <span class="title">{` "${inline.title}"`}</span>
    {/if}
  {:else if inline.kind === 'file'}
    <FileWord word={inline} />{#if around.isOpened && inline.hidden}
      <Opened text={inline.hidden} isExact />
    {/if}
  {:else}
    <svelte:element this={inline.kind}><Inlines inlines={inline.children} /></svelte:element>
  {/if}
{/each}

<style>
  .unbroken {
    white-space: pre-wrap;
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

  a:has(+ mark) {
    margin-right: 5px;
  }

  mark {
    border-radius: 3px;
    background: var(--press);
    box-shadow: 0 0 0 1px var(--press);
    color: var(--text-1);
    font: 13px/20px var(--mono);
    direction: ltr;
    unicode-bidi: isolate;
    box-decoration-break: clone;
    overflow-wrap: anywhere;
  }
</style>
