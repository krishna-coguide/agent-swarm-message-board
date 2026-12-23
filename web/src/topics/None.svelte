<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { whole } from '../window/whole';

  /** One line in any case, or it would push down what stands below: the first sentence that fits. */
  type Props = {
    words: string;
    /** The only swarm of which that is known. Null if it is of all of hers. */
    within: string | null;
    /** The field stands in the place of the head, so nothing else says which swarm it is. */
    isAtHead?: boolean;
    /** Its word can end in dots, as long as enough of it is left. It stands whole in the field. */
    hasDots?: boolean;
  };
  let { words, within, isAtHead = false, hasDots = false }: Props = $props();

  const start = $derived(within ? `No topic in ${within} is called` : 'No topic is called');
</script>

<!-- Measured anew with each letter. -->
{#key [words, within]}
  <span class="none" {@attach whole}>
    {#if hasDots}
      <span class="start" data-whole>{`${start} `}</span><b class={{ long: words.length > 6 }}>
        {words}
      </b>
    {:else}
      <span data-whole>{start} <b>{words}</b></span>
    {/if}
    <span class="short" data-whole="last">{start} that</span>
    <span class={{ shortest: true, two: isAtHead }}>
      {isAtHead && within ? `No topic in ${within}` : 'No topic here is called that'}
    </span>
  </span>
{/key}

<style>
  .none {
    display: flex;
    overflow: hidden;
    min-width: 0;
    white-space: nowrap;

    > * {
      overflow: hidden;
      min-width: 0;
    }

    > .short,
    > .shortest {
      display: none;
    }

    > :global([hidden] + .short:not([hidden])),
    > :global([hidden] + .short[hidden] + .shortest) {
      display: block;
    }
  }

  /* A long word gives way first, down to a few letters. A short one stands whole or not at all. */
  .start {
    white-space: pre;

    + b {
      flex: none;
    }

    + .long {
      flex: 0 1e6 auto;
      min-width: 5ch;
      text-overflow: ellipsis;
    }

    &:global([hidden]) + b {
      display: none;
    }

    &:global([hidden]) + b + :global(.short:not([hidden])),
    &:global([hidden]) + b + :global(.short[hidden] + .shortest) {
      display: block;
    }
  }

  /* Two lines have room beside the field. */
  .two {
    line-height: 16px;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  b {
    color: var(--text-1);
    font-weight: 500;
  }
</style>
