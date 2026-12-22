<script lang="ts">
  import Code from './Code.svelte';
  import Text from './Text.svelte';
  import type { CodePart } from './tree';

  let { parts }: { parts: CodePart[] } = $props();
</script>

{#each parts as part (part)}
  {#if part.kind === 'text'}
    <Text text={part.text} />
  {:else}
    <span class={part.classes}><Code parts={part.children} /></span>
  {/if}
{/each}
