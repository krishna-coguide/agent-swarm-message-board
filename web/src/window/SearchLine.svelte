<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  type Props = {
    /** The same, always with less. */
    texts: readonly string[];
    /** It may take no second line: something stands below it already. */
    isLow: boolean;
  };
  let { texts, isLow }: Props = $props();

  let room = $state(0);
  let needed = $state<Record<string, number>>({});
  const text = $derived.by(() => {
    if (!isLow) return texts[0];
    return texts.find((text) => (needed[text] ?? 0) <= room) ?? texts.at(-1);
  });
</script>

<div class="measure" aria-hidden="true">
  {#each texts as text (text)}<span bind:offsetWidth={needed[text]}>{text}</span>{/each}
</div>
<p role="status">
  <span class={{ low: isLow }} bind:clientWidth={room}>{text ?? '\u00a0'}</span>
</p>

<style>
  .measure {
    height: 0;
    overflow: hidden;
    visibility: hidden;
    font-size: 13px;

    span {
      display: inline-block;
      white-space: nowrap;
    }
  }

  p > span {
    display: block;
  }

  .low {
    white-space: nowrap;
  }
</style>
