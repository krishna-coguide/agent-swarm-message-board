<script lang="ts">
  import Picture from './Picture.svelte';
  import Row from './Row.svelte';
  import { inPieces, type Shown, sizeOf } from './shown';

  /** Files that stand directly after one another. */
  let { shown }: { shown: Shown[] } = $props();

  const GONE = { expired: 'no longer kept', taken_back: 'taken back' };
</script>

{#snippet one(it: Shown, isSmall = false)}
  {#if it.file.state !== 'there'}
    <div class={{ gone: true, alone: !it.sentence }}>
      {#if it.sentence}<p>{it.sentence}</p>{/if}
      <p class="small">{it.file.name}, {sizeOf(it.file.size)}, {GONE[it.file.state]}</p>
    </div>
  {:else if it.file.kind.type === 'picture'}
    <Picture
      address={it.address}
      name={it.file.name}
      sentence={it.sentence}
      width={it.file.kind.width}
      height={it.file.kind.height}
      {isSmall}
    />
  {:else}
    {#if it.sentence}<p class="above">{it.sentence}</p>{/if}
    <Row address={it.address} name={it.file.name} size={it.file.size} />
  {/if}
{/snippet}

<div class="files">
  <!-- No two files of a post have the same name. -->
  {#each inPieces(shown) as { first, small } (first.file.name)}
    {#if small}
      <div class="few">
        {#each small as it (it.file.name)}{@render one(it, true)}{/each}
      </div>
    {:else}
      {@render one(first)}
    {/if}
  {/each}
</div>

<style>
  /* The margins of what stands first in here join that of the text around it. */
  .files > :global(figure),
  .gone {
    margin-top: 16px;
  }

  .files > :global(figure + figure) {
    margin-top: 18px;
  }

  .files:first-child > :global(:first-child) {
    margin-top: 0;
  }

  .above:not(:first-child) {
    margin-top: 16px;
  }

  .few {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 16px;
  }

  .small {
    margin-top: 4px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  .alone {
    margin-top: -3px;

    .small {
      margin: 0;
    }
  }

  .files > :global(* + .row),
  :global(*) + .alone {
    margin-top: 9px;
  }

  :global([data-width='phone']) .small {
    line-height: 26px;
  }
</style>
