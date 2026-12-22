<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  let { children, ...rest }: HTMLAttributes<HTMLElement> = $props();
</script>

<!-- Around everything that is drawn of what somebody has written, a post as well as a file. -->
<div class="markdown" {...rest}>{@render children?.()}</div>

<style>
  .markdown {
    /* The room in which the numbers of a list stand out. What clips must reach as far. */
    margin-left: -8px;
    padding-left: 8px;
    overflow-wrap: break-word;
    /* Hundreds of marks on one letter would be painted over the posts beside it. The margin
       keeps the focus ring of a link at the edge. */
    overflow: clip !important;
    overflow-clip-margin: 0.25rem;
  }

  /* As in Text.svelte, for coloured code and code in a line: thousands of << in one line take
     Chromium 30 seconds. If ordinary text ever gets a font that joins signs, it needs this too. */
  .markdown :global(code) {
    font-kerning: none !important;
    font-variant-ligatures: none !important;
  }

  /* A link and the name of its site or file. Paragraphs of their own: no writing from right to
     left, and no characters before them that turn it, can part the two or turn the name. An
     isolating element does not hold against 125 of those, nor where a line wraps. */
  .markdown :global(:is(a:has(> .text), .site)) {
    display: inline-block !important;
    max-width: 100% !important;
  }

  /* Else a bullet or number stands beside the last line of a long link. */
  .markdown :global(a:has(> .text)) {
    vertical-align: top;
  }

  .markdown :global(.text) {
    unicode-bidi: isolate !important;
  }

  /* Each line in the direction of its own first letter, or 40 ms is torn apart in Hebrew. All of it
     begins at the left, as its bullets and numbers. Both rules hold only where something can turn:
     see MAX_IN_LINE. */
  .markdown :global(.turning) {
    unicode-bidi: plaintext !important;
  }

  /* Their letters say nothing about the direction of the sentence they stand in. */
  .markdown :global(.turning :is(code, .mention)) {
    unicode-bidi: isolate !important;
  }

  /* Where a line can end nearly everywhere WebKit needs 4 seconds for the prettiest ends of 62,000
     signs, however many paragraphs they are in. Opened, whole addresses and titles are among them.
     It needs longer still for long ones in two directions: see MAX_EVEN. */
  .markdown :global(.loose),
  .markdown[data-opened] :global(p) {
    text-wrap: wrap !important;
  }
</style>
