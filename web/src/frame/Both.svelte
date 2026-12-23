<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  type Props = {
    name: string;
    /** Its swarm. */
    swarm: string;
  };
  let { name, swarm }: Props = $props();
</script>

<!-- What says which swarm it is, is never cut: without room beside the name it stands below. -->
<span><span>{name}</span><span class="swarm">{swarm}</span></span>

<style>
  span {
    overflow-wrap: anywhere;
  }

  span:has(> .swarm) {
    display: flex;
    flex-wrap: wrap;
    gap: 0 8px;
    min-width: 0;
  }

  .swarm {
    color: var(--text-3);
  }
</style>
