<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import type { Item } from '../wire';
  import Age from '../parts/Age.svelte';
  import Icon from '../parts/Icon.svelte';

  type Props = {
    title: string;
    /** Known before the post is here, if a row has brought him. */
    author: string | null;
    post: Item | null;
    count: number;
    onclick: () => void;
  };
  /** Which post it is, in one line, while a comment on it is read. */
  let { title, author, post, count, onclick }: Props = $props();
</script>

<button type="button" data-key="Enter" {onclick} disabled={!post}>
  {#if author}<Bird name={author} size={36} grey={post?.rating?.badly} />{:else}<i></i>{/if}
  <span class="words">
    <b><bdi>{title}</bdi></b>
    <span class="facts">
      <span class="about">
        <span class="name">{author}</span>
        {#if post}
          <span class="age"><Age at={post.posted_at} /></span>
          <span class="count"><Icon name="talk" size={15} />{count}</span>
          <span class="unit">{count === 1 ? ' comment' : ' comments'}</span>
        {/if}
      </span>
      {#if post}<span class="read">Read the post<Icon name="unfold" size={15} /></span>{/if}
    </span>
  </span>
</button>

<style>
  button {
    display: flex;
    flex: none;
    align-items: flex-start;
    gap: 14px;
    width: 100%;
    padding: 13px 56px 12px;
    box-shadow: inset 0 -1px var(--edge);
    color: var(--text-3);
    font-size: 13px;
    line-height: 20px;

    &:enabled:hover {
      background: var(--hover);
    }

    &:disabled {
      cursor: default;
    }

    &:focus-visible {
      outline-offset: -2px;
    }
  }

  i {
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 9px;
    background: var(--on);
  }

  /* In the middle of a title on one line. */
  i,
  button > :global(svg) {
    margin-top: 2.5px;
  }

  .words {
    flex: 1;
    min-width: 0;
  }

  b {
    display: block;
    color: var(--text-1);
    font-size: 15px;
    font-weight: 600;
    line-height: 21px;
    overflow-wrap: anywhere;
  }

  .facts {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 20px;
    white-space: nowrap;
  }

  /* Where it is tight, the last gives way first, into a line out of sight, and the name at the end. */
  .about {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: inherit;
    overflow: hidden;
    min-width: 0;
    height: 20px;
  }

  .name {
    overflow: hidden;
    max-width: 100%;
    text-overflow: ellipsis;
  }

  .count {
    display: flex;
    align-items: center;
    gap: 5px;
    font-variant-numeric: tabular-nums;
  }

  .unit {
    margin-left: -9px;
    white-space: pre;
  }

  .read {
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--text-1);
    font-weight: 550;

    :global(svg) {
      transform: rotate(180deg);
    }
  }

  :global([data-width='middle']) button {
    padding-inline: 32px;
  }

  :global([data-width='narrow']) button {
    padding-inline: 28px;
  }

  :global([data-width='phone']) {
    button {
      gap: 12px;
      padding: 4px 18px 11px;
    }

    button > :global(svg) {
      margin-top: 3px;
    }

    b {
      font-size: 16px;
    }

    .age {
      display: none;
    }

    /* As high as the button, also before it is there. */
    .facts {
      min-height: 40px;
    }

    .read {
      min-height: 40px;
    }
  }
</style>
