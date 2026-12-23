<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  type Props = {
    /** How far the comment is set in, under what it answers. */
    step: number;
    /** The steps whose line goes on to a comment below. */
    lines: number[];
  };
  let { step, lines }: Props = $props();
</script>

{#each lines as line (line)}
  <i class={{ line: true, own: line === step }} style:--line={line}></i>
{/each}
{#if step > 0}<i class="hook"></i>{/if}

<style>
  /* A line runs from under a bird, past other comments, to each answer. */
  .line {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc((var(--line) - var(--step)) * var(--step-width) + 15px);
    border-left: 1.5px solid var(--thread);

    &.own {
      top: 40px;
    }
  }

  .hook {
    position: absolute;
    top: 0;
    left: -31px;
    width: 24px;
    height: 17px;
    border: 1.5px solid var(--thread);
    border-width: 0 0 1.5px 1.5px;
    border-radius: 0 0 0 10px;
  }

  :global([data-width='phone']) i {
    display: none;
  }
</style>
