<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onMount } from 'svelte';
  import type { LiveTogether } from './board/together.svelte';
  import { FILE_GONE } from './markdown/reader';
  import Updated from './Updated.svelte';

  type Props = {
    together: LiveTogether;
    /** After an update nothing goes on in this page. */
    isTooOld: boolean;
    /** The door stands there. */
    isBehind?: boolean;
  };
  let { together, isTooOld, isBehind = false }: Props = $props();

  let isFileGone = $state(false);

  /** If something is not kept, or was sent and may not have arrived, in whatever swarm. A refused one
   * is only a text that is kept. */
  function askBeforeLeaving(event: BeforeUnloadEvent): void {
    // Only loading it again helps then, and what is kept comes back.
    if ((isTooOld || isFileGone) && !together.unkept) return;
    if (together.unkept || together.isUnsettled) event.preventDefault();
  }

  onMount(() => {
    // After an update the server no longer has the files this page would still load.
    const missed = () => (isFileGone = true);
    window.addEventListener(FILE_GONE, missed);
    return () => window.removeEventListener(FILE_GONE, missed);
  });
</script>

<svelte:window onbeforeunload={askBeforeLeaving} />

<!-- Not beside the door: a password that nobody has copied may stand there. -->
{#if isTooOld || (isFileGone && !isBehind)}
  <Updated unkept={together.unkeptByUpdate} />
{/if}
