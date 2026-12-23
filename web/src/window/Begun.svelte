<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';

  /** What the reader began to write on a post, and her name. */
  let { draft, me }: { draft: string; me: string } = $props();

  const MOST_CHARS = 64;
  const line = $derived(draft.trim().replaceAll(/\s+/g, ' '));
  const isCut = $derived(line.length > MOST_CHARS);
  const end = $derived(isCut ? line.slice(-MOST_CHARS).replace(/^\S*\s/, '') : line);
</script>

{#if end}
  <span class="draft">
    <Bird name={me} size={18} />
    <span class="spoken">You began to write:</span>
    <span class="end"><span>{isCut ? '… ' : ''}{end}</span></span>
  </span>
{/if}

<style>
  .draft {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 9px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    white-space: nowrap;

    > :global(svg) {
      opacity: 0.55;
    }
  }

  /* Where there is not enough room the beginning is cut off: the end says where she stopped. */
  .end {
    display: flex;
    flex: 1;
    justify-content: flex-end;
    overflow: hidden;
    container-type: inline-size;

    /* A soft edge of 16, only if it is wider than its place. */
    > span {
      margin-right: auto;
      mask-image: linear-gradient(
        to left,
        #000 calc(100cqw - clamp(0px, (100% - 100cqw) * 999, 16px)),
        transparent 100cqw
      );
    }
  }
</style>
