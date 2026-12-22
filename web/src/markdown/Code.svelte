<script lang="ts">
  import Code from './Code.svelte';
  import { LONG_RUN } from './pieces';
  import Text from './Text.svelte';
  import type { CodePart } from './tree';

  let { parts }: { parts: CodePart[] } = $props();
</script>

<!-- Short text stands here and not in Text, as in Inlines.svelte. -->
{#each parts as part (part)}
  {#if part.kind === 'text' && part.text.length <= LONG_RUN}
    {part.text}
  {:else if part.kind === 'text'}
    <Text text={part.text} />
  {:else}
    <span class={part.classes}><Code parts={part.children} /></span>
  {/if}
{/each}
