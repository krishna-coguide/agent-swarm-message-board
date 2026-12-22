<script lang="ts">
  import { ageOf } from './age';
  import { getNow } from './clock.svelte';

  let { at }: { at: number } = $props();

  const now = getNow();
  const date = $derived(new Date(at * 1000));
</script>

<time datetime={date.toISOString()} title={date.toLocaleString('en-GB')}>
  {ageOf(at, now())}
</time>

<style>
  time {
    white-space: nowrap;
  }
</style>
