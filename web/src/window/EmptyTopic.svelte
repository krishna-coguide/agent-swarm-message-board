<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board, Together } from '../board/board';
  import type { Width } from '../frame/width';
  import NewPost from '../writing/NewPost.svelte';
  import Follow from './Follow.svelte';

  type Props = {
    board: Board;
    together: Together;
    name: string;
    width: Width;
    /** To the feed, with this open beside it. */
    onopen: (item: number | null) => void;
    onsit: (name: string, topics: readonly string[]) => void;
  };
  let { board, together, name, width, onopen, onsit }: Props = $props();

  const source = $derived({ type: 'topic', name } as const);
  let post = $state<NewPost>();

  let nameHeight = $state(0);
  /** On two lines. One is 20 high. */
  const isBroken = $derived(nameHeight > 30);
</script>

<!-- There is nothing to choose, so it has neither the list nor the sheet. Whoever is here can only
  begin. -->
<div>
  {#if !post?.isPosted()}
    <header class={{ broken: isBroken }}>
      <div>
        <h1 tabindex="-1" bind:clientHeight={nameHeight}>{name}</h1>
        <Follow {board} {source} look="word" />
      </div>
      <!-- Somebody may be first while she is still writing. Without a connection the page can't know, and
        the foot of what she writes says so. -->
      {#if board.offlineSince === null && board.list(source, '').rows?.length === 0 && !board.list(source, '').waiting}
        <p>Nobody has spoken here yet</p>
      {/if}
    </header>
  {/if}
  <NewPost
    bind:this={post}
    {board}
    {together}
    about={null}
    topic={name}
    {width}
    onclose={null}
    onfeed={() => onopen(null)}
    {onopen}
    {onsit}
  />
</div>

<style>
  div {
    position: relative;
    display: grid;
    min-width: 0;
    min-height: 0;
  }

  header {
    position: absolute;
    z-index: 1;
    top: 0;
    left: 24px;

    div {
      display: flex;
      align-items: center;
      gap: 4px;
      height: 60px;
    }
  }

  h1 {
    outline: 0;
    margin-right: 8px;
    color: var(--text-1);
    font-size: 18px;
    font-weight: 650;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }

  p {
    margin-top: -16px;
    color: var(--text-2);
    font-size: 15px;
    line-height: 24px;
  }

  :global([data-width='phone']) {
    div:has(> header) {
      grid-template-rows: 96px 1fr;
    }

    header {
      position: static;
      padding: 6px 18px 0;

      div {
        height: 52px;
      }
    }

    h1 {
      font-size: 24px;
      letter-spacing: -0.02em;
    }

    p {
      margin-top: -10px;
    }

    .broken {
      div {
        height: auto;
      }

      h1 {
        line-height: 27px;
      }

      p {
        margin-top: 2px;
      }
    }
  }
</style>
