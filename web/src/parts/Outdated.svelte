<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Unkept } from '../board/board';
  import { again } from './again';
  import Icon from './Icon.svelte';

  type Props = {
    unkept: Unkept;
    kept?: string;
    /** Not beside her words. It gives way, with the box it stands in, to one that does. */
    isApart?: boolean;
  };
  let { unkept, kept = 'Nothing you wrote is lost.', isApart = false }: Props = $props();

  const says = $derived.by(() => {
    if (unkept === null) return kept;
    if (unkept === 'words') return 'Copy what you wrote before you reload.';
    return again(unkept);
  });
</script>

<!-- Stands in the place of "No connection" when only loading the page again helps, or she would look
  for the fault in her network. -->
<span role="status" data-outdated={isApart ? 'apart' : 'beside'}>
  <b>Qualm was updated.</b>
  <span>{says}</span>
</span>
<!-- If the press closed the empty line she stands in, the button would move away under it. -->
<button
  type="button"
  onmousedown={(event) => event.preventDefault()}
  onclick={() => location.reload()}
>
  <Icon name="again" size={15} />Reload
</button>

<style>
  /* What is inert lies under something else. */
  :global(body:has([data-outdated='beside']:not([inert] *)) :has(> [data-outdated='apart'])) {
    display: none;
  }

  button {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 7px;
  }
</style>
