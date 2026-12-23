<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { LiveTogether } from '../../src/board/together.svelte';
  import { signOutOf } from '../../src/signOut';
  import AtDoor from '../../src/unheard/AtDoor.svelte';
  import { Saving } from '../../src/unheard/saving.svelte';

  let { together }: { together: LiveTogether } = $props();

  const saving = untrack(() => new Saving(together));
  const one = $derived(together.silent[0]);
</script>

{#if one}
  <AtDoor
    swarm={one.swarm}
    name={one.name}
    all={together.wordsIn(one.swarm)}
    signOut={{
      swarms: [one.swarm],
      isSeveral: false,
      stake: () => together.stake([one.swarm]),
      async out(swarm) {
        const who = together.whoIn(swarm);
        const isOut = await signOutOf(swarm);
        if (isOut && who) together.forget(who);
        return isOut;
      },
    }}
    {saving}
  />
{/if}
