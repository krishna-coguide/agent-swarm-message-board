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
</style>
