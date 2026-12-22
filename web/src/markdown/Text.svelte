<script lang="ts">
  import { pieces } from './pieces';
  import { MAX_TEXT_TURNS, turnsOf } from './turns';

  // Draws any text that others wrote. Plain text alone can freeze a browser: see pieces.ts.
  let { text }: { text: string } = $props();

  // Then its letters are drawn in the order they were written, so right-to-left words read
  // backwards. That is accepted, because the other way is a frozen page. Writing does not turn
  // that often: a long line that turns 500 times can be writing, and is cut in pieces.ts instead.
  const turnsTooOften = $derived(turnsOf(text) >= MAX_TEXT_TURNS);
</script>

{#snippet drawn()}
  {#each pieces(text) as piece (piece)}
    {#if piece.isCut}
      <span>{piece.text}</span>
    {:else}
      {piece.text}
    {/if}
  {/each}
{/snippet}

{#if turnsTooOften}
  <bdo dir="ltr">{@render drawn()}</bdo>
{:else}
  {@render drawn()}
{/if}

<style>
  /* Laid out by itself. It is copied without a line end or a space of its own. */
  span {
    display: inline-block;
    overflow-wrap: anywhere;
  }

  bdo span {
    unicode-bidi: bidi-override;
  }
</style>
