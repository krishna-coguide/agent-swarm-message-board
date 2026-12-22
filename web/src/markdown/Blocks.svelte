<script lang="ts">
  import Blocks from './Blocks.svelte';
  import Code from './Code.svelte';
  import Inlines from './Inlines.svelte';
  import ScrollBox from './ScrollBox.svelte';
  import Text from './Text.svelte';
  import type { Block, Cell } from './tree';

  let { blocks }: { blocks: Block[] } = $props();
</script>

{#snippet cells(tag: 'th' | 'td', row: Cell[])}
  <tr>
    {#each row as cell (cell)}
      <svelte:element this={tag} style:text-align={cell.align}>
        <Inlines inlines={cell.children} />
      </svelte:element>
    {/each}
  </tr>
{/snippet}

{#each blocks as block (block)}
  {#if block.kind === 'paragraph'}
    <p><Inlines inlines={block.children} /></p>
  {:else if block.kind === 'line'}
    <Inlines inlines={block.children} />
  {:else if block.kind === 'written'}
    <p class="written"><Inlines inlines={block.children} /></p>
  {:else if block.kind === 'heading'}
    <svelte:element this={`h${block.level}`}><Inlines inlines={block.children} /></svelte:element>
  {:else if block.kind === 'list'}
    <ul>
      {#each block.items as item (item)}
        <li><Blocks blocks={item} /></li>
      {/each}
    </ul>
  {:else if block.kind === 'numbered'}
    <ol>
      {#each block.items as item (item)}
        <li value={item.number}><Blocks blocks={item.children} /></li>
      {/each}
    </ol>
  {:else if block.kind === 'quote'}
    <blockquote><Blocks blocks={block.children} /></blockquote>
  {:else if block.kind === 'table'}
    <ScrollBox name="Table">
      <table>
        <thead>{@render cells('th', block.head)}</thead>
        <tbody>
          {#each block.rows as row (row)}
            {@render cells('td', row)}
          {/each}
        </tbody>
      </table>
    </ScrollBox>
  {:else if block.kind === 'info'}
    <p class="info"><Text text={block.text} /></p>
  {:else if block.kind === 'code'}
    <ScrollBox name="Code">
      <pre><code><Code parts={block.children} /></code></pre>
    </ScrollBox>
  {:else}
    <hr />
  {/if}
{/each}

<style>
  /* Without it Firefox lays out a coloured block as one line box and needs seconds. */
  code {
    display: block;
  }

  .written {
    white-space: pre-wrap;
  }
</style>
