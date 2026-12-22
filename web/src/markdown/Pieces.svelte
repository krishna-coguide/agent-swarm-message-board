<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Blocks from './Blocks.svelte';
  import Inlines from './Inlines.svelte';
  import type { Long } from './pieces';
  import ScrollBox from './ScrollBox.svelte';
  import Text from './Text.svelte';
  import type { Cell } from './tree';
  import { wordsOf } from './words';

  /** One long block, as far as it is there. */
  let { block, pieces }: { block: Long; pieces: Long[] } = $props();

  // Each piece has a box of its own: in one box a browser would lay out all of them again with each
  // that comes. The columns are as wide as the first rows have made them.
  let head = $state<HTMLTableRowElement>();
  const isSpread = $derived(pieces.length > 1);
  // Stops here if it is the same: every step brings a new object around it, and the widths stay.
  const whole = $derived(block);
  const widths = $derived(
    isSpread && head ? [...head.cells].map((cell) => cell.getBoundingClientRect().width) : null,
  );
  const total = $derived(widths?.reduce((sum, width) => sum + width, 0) ?? 0);

  /** What is longest in each column of the whole table. The browser sees it in the first rows until
   * the widths are read, and so gives them the widths that all of it would have. A word without an
   * end is no reason for a wide column. */
  const longest = $derived.by(() => {
    if (whole.kind !== 'table') return [];
    const { head, rows } = whole;
    return head.map((_, column) => {
      const words = rows.reduce((most, { [column]: cell }) => {
        const own = cell ? wordsOf([{ kind: 'line', children: cell.children }]) : '';
        return own.length > most.length ? own : most;
      }, '');
      return words.replaceAll(/(\S{24})\S+/g, '$1').slice(0, 100);
    });
  });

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
              {#if at === 0 && !widths}
                <tr aria-hidden="true">
                  {#each longest as words, column (column)}
                    <td class="longest"><div>{words}</div></td>
                  {/each}
                </tr>
              {/if}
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
              ><Text text={piece.text || '\n'} drawn={piece.drawn || undefined} /></span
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

  .longest {
    padding-block: 0 !important;
    border: 0 !important;

    > div {
      overflow: hidden;
      height: 0;
    }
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
