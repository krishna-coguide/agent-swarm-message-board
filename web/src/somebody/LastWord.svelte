<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import Age from '../parts/Age.svelte';
  import type { Word } from './heard.svelte';

  type Props = {
    /** Null while it is on its way: its room is kept. */
    word: Word | null;
    /** Below the text of the large post, or in one paragraph below a small one. */
    isLarge: boolean;
    /** When the page was opened, in Unix seconds. */
    openedAt: number;
    /** It has stood on the screen, all of it. */
    read: (word: Word) => Attachment;
  };
  let { word, isLarge, openedAt, read }: Props = $props();

  const HOUR = 3600;
</script>

<div class={{ last: true, large: isLarge }}>
  {#if word}
    <!-- Its speaker stands there while the word is fresh, and does not leave under her eyes. -->
    {#if openedAt - word.posted_at < HOUR}
      <Bird name={word.author} size={isLarge ? 28 : 22} grey={word.rating?.badly} />
    {/if}
    <p {@attach read(word)}>
      <b>{word.author}</b>
      <span><Age at={word.posted_at} /></span>
      <!-- A mark that turns letters round reaches neither the name nor the age. -->
      <bdi>{word.words}</bdi>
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

    > :global(svg) {
      flex: none;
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
    }

    p {
      -webkit-line-clamp: 3;
      line-clamp: 3;
    }

    bdi {
      display: block;
    }
  }

  :global([data-width='phone']) p {
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }
</style>
