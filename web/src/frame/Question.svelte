<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { notAtOnce } from '../parts/double';

  type Props = {
    /** The row whose place it takes. */
    name: string;
    children: Snippet;
    /** The one that changes nothing first. */
    answers: Snippet;
  };
  let { name, children, answers }: Props = $props();
</script>

<div
  class="question"
  role="group"
  aria-label={name}
  {@attach (question) => question.scrollIntoView({ block: 'nearest' })}
>
  <div role="alert">{@render children()}</div>
  <div class="answers" {@attach notAtOnce}>{@render answers()}</div>
</div>

<style>
  .question {
    padding: 7px 10px 0;
    font-size: 13px;
    line-height: 18px;
  }

  .question :global(p) {
    text-wrap: balance;
    overflow-wrap: anywhere;
  }

  .question :global(p + p) {
    margin-top: 8px;
  }

  .answers {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    margin-top: 3px;

    > :global(button) {
      min-height: 32px;
      color: var(--text-3);
      font-weight: 500;
      text-align: left;
      overflow-wrap: anywhere;
    }

    > :global(button:first-child),
    > :global(button:hover:enabled) {
      color: var(--text-1);
    }
  }

  :global([data-width='phone']) {
    .question {
      padding: 12px 0 0;
      scroll-margin-bottom: 16px;
      color: var(--text-1);
      font-size: 15px;
      line-height: 22px;
    }

    .answers {
      justify-content: start;
      gap: 28px;
      margin: 0;

      > :global(button) {
        min-height: 44px;
      }
    }
  }
</style>
