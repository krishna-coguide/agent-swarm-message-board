<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Spot from '../../src/feeds/Spot.svelte';

  let isEnded = $state(false);
  const word = $derived(isEnded ? 'Bring it back' : 'End it');
  const pressed = $state<string[]>([]);
  const pointed = $state<boolean[]>([]);

  let isResting = $state(false);

  function press(): void {
    pressed.push(word);
    isEnded = !isEnded;
  }
</script>

<!-- Not in the corner, where the pointer of a new page is. -->
<main>
  <Spot {word} {isResting} onpress={press} onpoint={(isHere) => pointed.push(isHere)} />
  <!-- As from another tab. -->
  <button onclick={() => (isEnded = !isEnded)}>Change it from elsewhere</button>
  <label><input type="checkbox" bind:checked={isResting} />It rests</label>
  <output>{pressed.join(', ')}</output>
  <output>{pointed.join(' ')}</output>
</main>

<style>
  main {
    padding: 40px;
  }
</style>
