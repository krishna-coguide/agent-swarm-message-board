<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { whole } from '../window/whole';

  /** As long as only this swarm is asked for its topics, nobody can say that there is none in the others.
   * One line in any case, or it would push down what stands below: the first sentence that fits. */
  type Props = {
    words: string;
    within: string;
    /** The field stands in the place of the head, so nothing else says which swarm it is. */
    isAtHead?: boolean;
  };
  let { words, within, isAtHead = false }: Props = $props();
</script>

<!-- Measured anew with each letter. -->
{#key words}
  <span class="none" {@attach whole}>
    <span data-whole>No topic in {within} is called <b>{words}</b></span>
    <span class="short" data-whole="last">No topic in {within} is called that</span>
    <span class={{ shortest: true, two: isAtHead }}>
      {isAtHead ? `No topic in ${within}` : 'No topic here is called that'}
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
