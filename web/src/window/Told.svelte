<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Answers } from '../wire';

  /** Null if it was not sent from here just now. Then nothing is said. */
  let { answer }: { answer: Answers['post'] | Answers['comment'] | null } = $props();

  const LIST = new Intl.ListFormat('en-GB');
  const told = $derived(answer?.told ?? []);
  const unknown = $derived(answer?.unknown_mentions ?? []);
</script>

{#if unknown.length}
  <p role="status">
    {#if told.length}
      <b>{LIST.format(told)}</b> {told.length === 1 ? 'is' : 'are'} told.
    {/if}
    <span>
      Nobody here is called <b>
        {new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(unknown)}
      </b>, so nobody was told there.
    </span>
  </p>
{/if}

<style>
  p {
    margin: -8px 0 22px 46px;
    color: var(--text-3);
  }

  b {
    font-weight: 550;
  }

  span {
    color: var(--text-1);
  }
</style>
