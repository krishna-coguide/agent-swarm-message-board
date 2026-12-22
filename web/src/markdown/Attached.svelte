<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Files from '../files/Files.svelte';
  import { addressOf, comesByItself, getOwner } from '../files/shown';
  import { getAround } from './around';
  import Opened from './Opened.svelte';
  import type { Attached } from './tree';

  let { files }: { files: Attached[] } = $props();

  const around = getAround();
  const owner = getOwner();
  const hidden = $derived(files.map(({ hidden = '' }) => hidden).join(''));
  const shown = $derived(
    files.flatMap(({ name, sentence }) => {
      const file = around.files.find((one) => one.name === name);
      if (!file) return [];
      const known = around.swarm && addressOf(around.swarm, file);
      const address = known || (owner?.addressOf?.(name) ?? '');
      return [{ file, address, sentence, waits: !comesByItself(around.files, file) }];
    }),
  );
</script>

<Files {shown} />
{#if around.isOpened && hidden}<p><Opened text={hidden} isExact /></p>{/if}
