<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Unfold from './Unfold.svelte';

  type Props = { count: number; isOpened: boolean; onclick: () => void };
  let { count, isOpened, onclick }: Props = $props();
</script>

<!-- Shows what nobody sees in a text. -->
<Unfold {onclick}>
  {isOpened ? 'Show less' : `Show ${count} invisible ${count === 1 ? 'character' : 'characters'}`}
</Unfold>
