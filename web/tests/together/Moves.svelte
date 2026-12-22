<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { LiveTogether } from '../../src/board/together.svelte';
  import { Moving } from '../../src/frame/moving.svelte';

  let { together }: { together: LiveTogether } = $props();

  const moving = untrack(() => new Moving(() => together.boards));
  $effect(() => moving.follow());
  Object.assign(window, { moving, Moving });
</script>

<ul aria-label="Moving">
  {#each moving.topics as { board, topic } (`${board.swarm} ${topic.name}`)}
    <li>{[topic.name, board.swarm, ...moving.joinedIn(board, topic.name)].join(' ')}</li>
  {/each}
</ul>
