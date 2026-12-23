<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Words } from '../board/board';
  import { unturned } from '../markdown/hidden';
  import { isRepeated } from '../parts/double';
  import WholeNames from '../parts/WholeNames.svelte';
  import type { Saving } from './saving.svelte';
  import { piecesOf } from './taken';

  /** One text of hers, whole, as she typed it. */
  let { words, saving }: { words: Words; saving: Saving } = $props();

  const pieces = $derived(piecesOf(words));
  /** Each line reads for itself, so a mark that turns the reading has its partner in the same one. */
  const drawn = (text: string) => text.split('\n').map(unturned).join('\n');
</script>

<div class="text">
  {#if words.title}<p class="title"><bdi><WholeNames text={unturned(words.title)} /></bdi></p>{/if}
  {#each pieces as part, at (at)}
    {#if typeof part === 'string'}
      <p>{drawn(part)}</p>
    {:else}
      {const { file } = $derived(part)}
      <p class="file">
        {#if saving.isUnreadable(words, file)}
          <bdi dir="ltr">{unturned(file.name)}</bdi> was changed or moved on your computer.
        {:else if file.source}
          <b><bdi dir="ltr">{unturned(file.name)}</bdi></b>
          <button
            type="button"
            aria-label="Save {file.name}"
            onclick={() => {
              if (!isRepeated()) void saving.save(words, file);
            }}
          >
            Save
          </button>
        {:else}
          <bdi dir="ltr">{unturned(file.name)}</bdi> is no longer here.
        {/if}
      </p>
      {#if part.words}<p class="shows">{drawn(part.words)}</p>{/if}
    {/if}
  {/each}
</div>

<style>
  p {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    unicode-bidi: plaintext;

    & + & {
      margin-top: 9px;
    }
  }

  .title {
    color: var(--text-1);
    font-weight: 600;
  }

  .file {
    color: var(--text-2);
    white-space: normal;
    /* The sentence is ours, whatever the name is written in, and that ends as everywhere in `.png`. */
    unicode-bidi: normal;

    &:not(:has(button)) {
      text-wrap: balance;
    }
  }

  b {
    margin-right: 6px;
    color: var(--text-1);
    font-weight: 500;
  }

  button {
    position: relative;
    color: var(--text-2);
    font-weight: 500;

    &:hover {
      color: var(--text-1);
    }

    /* Room for a finger. */
    &::after {
      position: absolute;
      inset: -10px -12px;
      content: '';
    }
  }

  .file + .shows {
    margin-top: 0;
  }
</style>
