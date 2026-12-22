<script lang="ts">
  import Files from '../files/Files.svelte';
  import { addressOf } from '../files/shown';
  import { getAround } from './around';
  import type { Attached } from './tree';

  let { files }: { files: Attached[] } = $props();

  const around = getAround();
  const shown = $derived(
    files.flatMap(({ name, sentence }) => {
      const file = around.files.find((one) => one.name === name);
      return file && around.swarm
        ? [{ file, address: addressOf(around.swarm, file), sentence }]
        : [];
    }),
  );
</script>

<Files {shown} />
