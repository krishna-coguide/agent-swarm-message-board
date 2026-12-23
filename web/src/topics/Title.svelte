<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board } from '../board/board';
  import { namesInPlain } from '../markdown/lex';
  import { saidIn } from '../parts/said';
  import { addressOf } from '../router';
  import type { Row } from '../wire';
  import { isUnread } from '../window/choice.svelte';

  type Props = {
    board: Board;
    row: Row;
    /** The topic it stands under. */
    topic: string;
    /** Says so if the post is at home in another one. */
    hasHome?: boolean;
    /** All of the page is read. */
    isPale?: boolean;
  };
  let { board, row: known, topic, hasHome = false, isPale = false }: Props = $props();

  const row = $derived(board.row(known.listed.item) ?? known);

  const { item, author, topics } = $derived(row.listed);
  const said = $derived(saidIn(row.listed));
  const href = $derived(
    addressOf(board.swarm, { source: { type: 'topic', name: topic }, words: '', item }),
  );
  const home = $derived(hasHome && topics[0] !== topic ? topics[0] : null);
  /** The reader's own name stands out. */
  const pieces = $derived.by(() => {
    const calls = namesInPlain(said).filter(({ name }) => name === board.me);
    const cuts = [0, ...calls.flatMap(({ start, end }) => [start, end]), said.length];
    return cuts.slice(1).map((end, index) => said.slice(cuts[index], end));
  });
</script>

<p class={{ unread: !isPale && isUnread(board, row) }}>
  <a {href}>
    <bdi>
      {#each pieces as piece, index (index)}{#if index % 2}<span class="you">
            {piece}
          </span>{:else}{piece}{/if}{/each}
    </bdi>
  </a>
  <span class="by">{author}{home ? ` in ${home}` : ''}</span>
</p>

<style>
  p {
    color: var(--text-2);
    font-size: 15px;
    font-weight: 450;
    letter-spacing: -0.016em;
    line-height: var(--title-line, 22px);
    overflow-wrap: anywhere;
  }

  .unread {
    color: var(--text-1);
  }

  a {
    position: relative;
    z-index: 1;
    text-decoration: none;
  }

  .you {
    color: var(--you-text);
  }

  .by {
    margin-left: 6px;
    color: var(--text-3);
    font-size: 13px;
    font-weight: 400;
    white-space: nowrap;
  }

  :global([data-width='phone']) {
    p {
      margin-top: 2px;
      font-size: 15.5px;
      font-weight: 400;
      line-height: 21px;
      text-wrap: balance;
    }

    .unread {
      font-weight: 500;
    }

    p + :global(p) {
      margin-top: 7px;
    }

    .by {
      margin-left: 4px;
      font-size: 13.5px;
      letter-spacing: 0;
    }
  }
</style>
