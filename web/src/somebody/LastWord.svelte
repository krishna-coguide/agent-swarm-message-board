<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import { drawnWords } from '../markdown/words';
  import Age from '../parts/Age.svelte';
  import WholeNames from '../parts/WholeNames.svelte';
  import type { Word } from './heard.svelte';

  type Props = {
    /** Null while it is on its way: its room is kept. */
    word: Word | null;
    /** Below the text of the large post, or in one paragraph below a small one. */
    isLarge: boolean;
    /** It has stood on the screen, all of it. */
    read: (word: Word) => Attachment;
  };
  let { word, isLarge, read }: Props = $props();

  /** A short last sentence is never broken: its last word alone would hang below. */
  const SHORT = 25;
  const parts = $derived.by(() => {
    const words = drawnWords(word?.words ?? '');
    // With the space before it and what ends the one before. If all of it is one sentence, that one
    // is longer.
    const tail = words.slice(-SHORT - 2);
    const found = /[^.?!]+[.?!]*$/.exec(tail)?.[0] ?? '';
    // The sign between two blocks stays with what is before it.
    const end = found.replace(/^[\s·]+/, '');
    const isShort = end.length <= SHORT && (found !== tail || tail === words);
    return isShort ? [words.slice(0, words.length - end.length), end] : [words, ''];
  });
</script>

<div class={{ last: true, large: isLarge }}>
  {#if word}
    <Bird name={word.author} size={isLarge ? 28 : 22} grey={word.rating?.badly} />
    <p {@attach !word.files.length && read(word)}>
      <b>{word.author}</b>
      <span><Age at={word.posted_at} /></span>
      <!-- A mark that turns letters round reaches neither the name nor the age. -->
      <bdi><WholeNames text={parts[0] ?? ''} /><i>{parts[1]}</i></bdi>
    </p>
  {/if}
</div>

<style>
  .last {
    display: flex;
    gap: 8px;
    min-height: 19px;
    margin-top: 6px;
    color: var(--text-2);
    font-size: 13px;
    line-height: 19px;

    /* It is higher than a line, and the line counts. */
    > :global(svg) {
      flex: none;
      margin: -1.5px 0;
    }
  }

  p {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow-wrap: anywhere;
  }

  b {
    font-weight: 600;
  }

  span {
    margin: 0 5px 0 3px;
    color: var(--text-3);
  }

  i {
    font-style: normal;
    white-space: nowrap;
  }

  .large {
    position: relative;
    min-height: 40px;
    margin-top: 14px;
    padding-left: 38px;
    font-size: 14px;
    line-height: 20px;

    > :global(svg) {
      position: absolute;
      top: 5px;
      left: 0;
      margin: 0;
    }

    p {
      -webkit-line-clamp: 3;
      line-clamp: 3;
    }

    bdi {
      display: block;
    }
  }

  :global([data-width='phone']) {
    .last {
      gap: 10px;
      font-size: 14px;
      line-height: 20px;

      > :global(svg) {
        width: 28px;
        height: 28px;
      }

      &:not(.large) > :global(svg) {
        margin: -1px 0 -7px;
      }
    }

    p {
      -webkit-line-clamp: 3;
      line-clamp: 3;
    }
  }
</style>
