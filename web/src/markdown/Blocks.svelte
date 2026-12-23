<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { getOwner } from '../files/shown';
  import AmongWords from './AmongWords.svelte';
  import Attached from './Attached.svelte';
  import Blocks from './Blocks.svelte';
  import Code from './Code.svelte';
  import Formula from './Formula.svelte';
  import Inlines from './Inlines.svelte';
  import Picture from './Picture.svelte';
  import ScrollBox from './ScrollBox.svelte';
  import Text from './Text.svelte';
  import type { Block, Cell, Inline } from './tree';
  import { inLine, isLoose, isWordy } from './words';

  // Counts the quotes and lists around these blocks.
  let { blocks, depth = 0 }: { blocks: Block[]; depth?: number } = $props();

  const owner = getOwner();

  /** It begins with a box, ticked or not, and needs no bullet before it. */
  const isTask = ([first]: Block[]) =>
    (first?.kind === 'line' || first?.kind === 'paragraph') &&
    /^[\u2610\u2611] /.test(inLine(first.children.slice(0, 1)));

  /** WebKit sets the bullet of an item too low if no letter stands before it. */
  function isLed([first, ...rest]: Inline[]): boolean {
    if (first?.kind === 'box') return isLed(rest);
    if (first && 'children' in first) return isLed(first.children);
    return first?.kind === 'formula';
  }

  // The box of a task is a line of its own.
  const startOf = (item: Block[]) =>
    item.slice(0, 2).flatMap((block) => (block.kind === 'line' ? block.children : []));

  /** Such as a date. It stays on one line beside a cell that has room to give. */
  function isShort({ children }: Cell): boolean {
    const [line] = children;
    const [first, ...others] = line?.kind === 'turning' ? line.children : children;
    return !others.length && (!first || (first.kind === 'text' && first.text.length <= 14));
  }
  /** More of them on one line would make a table wider than its room. */
  const MOST_SHORT = 3;
  function isRoomy(row: Cell[]): boolean {
    const { length } = row.filter(isShort);
    return length < row.length && length <= MOST_SHORT;
  }
</script>

{#snippet cells(tag: 'th' | 'td', row: Cell[])}
  <tr class={{ roomy: isRoomy(row) }}>
    {#each row as cell (cell)}
      <svelte:element
        this={tag}
        class={{ short: isShort(cell), wordy: isWordy(inLine(cell.children)) }}
        style:text-align={cell.align}
      >
        <Inlines inlines={cell.children} />
      </svelte:element>
    {/each}
  </tr>
{/snippet}

{#each blocks as block (block)}
  {#if block.kind === 'paragraph'}
    <p class={{ loose: isLoose(inLine(block.children, true)), led: isLed(block.children) }}>
      <Inlines inlines={block.children} />
    </p>
  {:else if block.kind === 'pictures'}
    <div class="pictures">
      {#each block.pictures as picture (picture)}<Picture {picture} />{/each}
    </div>
  {:else if block.kind === 'files'}
    <Attached files={block.files} />
  {:else if block.kind === 'line'}
    <Inlines inlines={block.children} />
  {:else if block.kind === 'written'}
    <p class={{ written: true, loose: isLoose(inLine(block.children, true)) }}>
      <Inlines inlines={block.children} />
    </p>
  {:else if block.kind === 'heading'}
    <svelte:element this={`h${block.level}`}><Inlines inlines={block.children} /></svelte:element>
  {:else if block.kind === 'list'}
    <ul class={{ flat: depth > 2 }}>
      {#each block.items as item (item)}
        <li class={{ task: isTask(item), led: item[0]?.kind === 'line' && isLed(startOf(item)) }}>
          <Blocks blocks={item} depth={depth + 1} />
        </li>
      {/each}
    </ul>
  {:else if block.kind === 'numbered'}
    <!-- Numbers of the browser's own are cut off beyond the margin. Without its marks WebKit
         takes a list for none: hence the role. -->
    <ol role="list" class={{ flat: depth > 2 }} style:--digits={Math.max(block.digits, 2)}>
      {#each block.items as item (item)}
        <li>
          <span class="number">{item.number}.</span>
          <Blocks blocks={item.children} depth={depth + 1} />
        </li>
      {/each}
    </ol>
  {:else if block.kind === 'quote'}
    <blockquote class={{ flat: depth > 1 }}>
      <Blocks blocks={block.children} depth={depth + 1} />
    </blockquote>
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
  {:else if block.kind === 'formula'}
    <Formula formula={block} />
  {:else if block.kind === 'code'}
    <ScrollBox name="Code">
      <pre><code
          >{#if block.coloured}<Code parts={block.coloured} />{:else}<Text
              text={block.text}
              drawn={block.drawn}
            />{/if}</code
        ></pre>
    </ScrollBox>
  {:else}
    <hr />
  {/if}
  {#if owner?.takeBack && block.kind !== 'list' && block.kind !== 'numbered' && block.kind !== 'quote'}
    <AmongWords words={block} />
  {/if}
{/each}

<style>
  /* Without it Firefox lays out a coloured block as one line box and needs seconds. */
  code {
    display: block;
    /* As wide as its longest line: the boxes of Text.svelte stay inside their parent. */
    width: max-content;
  }

  /* The first levels look as the browser draws them. If more moved in, a deep one would have no
     room left on a phone, and the post would cut it off: an agent would read what nobody sees.
     What is `important` in this folder keeps every letter in sight, and the look must not undo it. */
  .flat {
    padding-inline-start: 0 !important;
    list-style-position: inside;
  }

  /* Still seen as a quote: the line at its side stands in the margin of the level before. */
  blockquote.flat {
    margin-inline: -0.5rem 0 !important;
    border-inline-start: 2px solid;
    padding-inline-start: calc(0.5rem - 2px) !important;
  }

  /* Unseen and still there, or WebKit takes the list for none. */
  .task::marker {
    color: transparent;
  }

  /* Nothing that one sees, hears or copies, and no place to end a line. */
  .led:not(.task)::before,
  .task.led > :global(.tick + *)::before {
    content: '\2060' / '';
  }

  ol {
    list-style: none;

    /* An empty item has nothing but its number, which floats. */
    > li {
      min-height: 1lh;
    }
  }

  /* In the margin of the list, which Prose.svelte makes as wide as the longest needs. */
  .number {
    float: inline-start;
    box-sizing: border-box;
    text-align: end;
  }

  .flat > li > .number {
    float: none !important;
    margin: 0 !important;
  }

  /* Else a flat bullet or number has a line of its own. The p is drawn by another Blocks. */
  ul.flat > li > :global(p:first-child),
  .flat > li > .number + :global(p) {
    display: inline;
  }

  .pictures:not(:first-child) {
    padding-top: 4px;
  }

  .written {
    white-space: pre-wrap;
  }
</style>
