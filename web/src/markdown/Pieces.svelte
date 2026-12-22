<script lang="ts">
  import { untrack } from 'svelte';
  import Blocks from './Blocks.svelte';
  import Inlines from './Inlines.svelte';
  import type { Long } from './pieces';
  import { wordsOf } from './plain';
  import ScrollBox from './ScrollBox.svelte';
  import Text from './Text.svelte';
  import type { Cell } from './tree';

  /** One long block, as far as it is there. */
  let { block, pieces }: { block: Long; pieces: Long[] } = $props();

  // Each piece has a box of its own: in one box a browser would lay out all of them again with each
  // that comes. The columns are as wide as the first rows have made them.
  let head = $state<HTMLTableRowElement>();
  const isSpread = $derived(pieces.length > 1);
  // Stops here if it is the same: every step brings a new object around it, and the widths stay.
  const whole = $derived(block);
  const widths = $derived(isSpread && head ? [...head.cells].map(widthOf) : null);
  const total = $derived(widths?.reduce((sum, width) => sum + width, 0) ?? 0);

  /** Enough for most words. */
  const LATE_PX = 80;
  /** What comes only later can be longer. Then the column gets as much more, up to that. */
  function widthOf(cell: HTMLElement, column: number): number {
    const { width } = cell.getBoundingClientRect();
    const [first] = untrack(() => pieces);
    if (whole.kind !== 'table' || first?.kind !== 'table') return width;
    const lengthIn = ({ [column]: cell }: Cell[]) =>
      cell ? wordsOf([{ kind: 'line', children: cell.children }]).length : 0;
    const longest = (rows: Cell[][]) =>
      rows.reduce((most, row) => Math.max(most, lengthIn(row)), 0);
    const [measured, all] = [longest([whole.head, ...first.rows]), longest(whole.rows)];
    if (all <= measured) return width;
    return Math.max(width, measured ? Math.min(LATE_PX, (width * all) / measured) : LATE_PX);
  }

  // Several tables that are one for a screen reader. Inside of what is no table to it, a row is a
  // row only if it says so.
  const ROLES = { group: 'rowgroup', row: 'row' } as const;

  // Decided for all of it, or the pieces would begin at two places.
  const isFlat = $derived(
    block.kind === 'numbered' && block.items.some(({ number }) => number > 99),
  );
</script>

{#snippet cells(tag: 'th' | 'td', row: Cell[])}
  {#each row as cell (cell)}
    <svelte:element
      this={tag}
      role={tag === 'th' ? 'columnheader' : 'cell'}
      style:text-align={cell.align}
    >
      <Inlines inlines={cell.children} />
    </svelte:element>
  {/each}
{/snippet}

{#if block.kind === 'table'}
  <ScrollBox name="Table">
    <div role="table">
      {#each pieces as piece, at (piece)}
        {#if piece.kind === 'table'}
          <table
            role="presentation"
            class={{ fixed: widths }}
            style:min-width={widths && `${total}px`}
          >
            {#if widths}
              <colgroup>
                {#each widths as width, column (column)}
                  <col style:width="{(100 * width) / total}%" />
                {/each}
              </colgroup>
            {/if}
            {#if at === 0}
              <thead role={ROLES.group}>
                <tr role={ROLES.row} bind:this={head}>{@render cells('th', block.head)}</tr>
              </thead>
            {/if}
            <tbody role={ROLES.group}>
              {#each piece.rows as row (row)}<tr role={ROLES.row}>
                  {@render cells('td', row)}
                </tr>{/each}
            </tbody>
          </table>
        {/if}
      {/each}
    </div>
  </ScrollBox>
{:else if block.kind === 'code'}
  <ScrollBox name="Code">
    <pre><code
        >{#each pieces as piece (piece)}{#if piece.kind === 'code'}<span
              ><Text text={piece.text || '\n'} /></span
            >{/if}{/each}</code
      ></pre>
  </ScrollBox>
{:else}
  <div class="items">
    {#each pieces as piece (piece)}<Blocks blocks={[piece]} depth={isFlat ? 3 : 0} />{/each}
  </div>
{/if}

<style>
  /* Without a width of its own a table is not laid out by its columns. */
  .fixed {
    table-layout: fixed;
    width: 100%;
    /* Its columns do not grow, so a long word would lie over the cells beside it. */
    overflow-wrap: anywhere !important;
  }

  code {
    display: block;
    width: max-content;
  }

  /* Each ends its last line, so copying gives the exact text. */
  span {
    display: block;
  }

  .items > :global(* + *) {
    margin-top: 6px;
  }
</style>
