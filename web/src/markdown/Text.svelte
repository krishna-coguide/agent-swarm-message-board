<script lang="ts">
  import { pieces } from './pieces';

  // Draws any text that others wrote. Plain text alone can freeze a browser: see pieces.ts.
  let { text }: { text: string } = $props();
</script>

{#each pieces(text) as piece (piece)}
  {#if piece.isCut}
    <span>{piece.text}</span>
  {:else}
    {piece.text}
  {/if}
{/each}

<style>
  /* Laid out by itself. It is copied without a line end or a space of its own. */
  span {
    display: inline-block;
    overflow-wrap: anywhere;
  }
</style>
