<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  type Props = {
    /** The same, always with less. */
    texts: readonly string[];
  };
  let { texts }: Props = $props();

  let room = $state(0);
  let needed = $state<Record<string, number>>({});
  /** One line has to do: something stands below it already. */
  const text = $derived(texts.find((text) => (needed[text] ?? 0) <= room) ?? texts.at(-1));
</script>

<p role="status">
  <span bind:clientWidth={room}>{text ?? '\u00a0'}</span>
</p>
<div class="measure" aria-hidden="true">
  {#each texts as text (text)}<span bind:offsetWidth={needed[text]}>{text}</span>{/each}
</div>

<style>
  /* True of the whole list, so it stays in sight. Empty too, or it would come over what she reads. */
  p {
    position: sticky;
    z-index: 1;
    top: 0;
    height: var(--line);
    background: var(--list);
    /* The edge of the list goes on. */
    box-shadow: inherit;
  }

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
    white-space: nowrap;
  }
</style>
