<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Files from '../files/Files.svelte';
  import { addressOf, comesByItself, getOwner, isReadable } from '../files/shown';
  import { unturned } from '../markdown/hidden';
  import type { Item } from '../wire';
  import { type Laid, lyingIn } from './laid';

  /** What he has laid there, as one word: hers lies in its place. */
  type Props = { item: Item; laid: Laid; swarm: string };
  let { item, laid, swarm }: Props = $props();

  const owner = getOwner();
  const { shown, others } = $derived(lyingIn(laid.files, false));
  const first = $derived(shown[0]?.file);
  const all = $derived(
    [...shown, ...others].map(({ file, words }) => ({
      file,
      address: addressOf(swarm, file),
      sentence: words,
      waits: !comesByItself(item.files, file),
    })),
  );
  const page = $derived(first && isReadable(first) ? owner?.pageOf?.(first) : undefined);
</script>

{#if first?.state === 'there'}
  <Files shown={all}>
    {#snippet arranged(open)}
      {#if first.kind.type === 'picture'}
        <button
          type="button"
          onmousedown={(event) => event.preventDefault()}
          onclick={() => open(first.name)}
        >
          Show large
        </button>
      {:else}
        <a
          href={page ?? addressOf(swarm, first)}
          download={page ? undefined : first.name}
          onclick={page ? undefined : owner?.readAgain}
        >
          {unturned(first.name)}
        </a>
      {/if}
    {/snippet}
  </Files>
{/if}
