<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board } from '../board/board';
  import Bird from '../bird/Bird.svelte';
  import { isCommon } from '../parts/common';
  import Icon from '../parts/Icon.svelte';
  import Offline from '../parts/Offline.svelte';
  import Rated from '../parts/Rated.svelte';
  import { pressBack } from '../router';
  import { rowsOf } from '../window/choice.svelte';
  import Follow from '../window/Follow.svelte';
  import type { Full } from '../window/full';
  import FullNote from '../window/FullNote.svelte';

  type Props = {
    board: Board;
    name: string;
    /** To the page of the name. */
    href: string;
    /** The sentence that is open. */
    open: number | null;
  };
  let { board, name, href, open }: Props = $props();

  const source = $derived({ type: 'author', name } as const);
  let full = $state.raw<Full | null>(null);
  const rows = $derived(rowsOf(board.list(source, '')));
  const rating = $derived(rows[0]?.listed.rating ?? null);

  /** Only whom he speaks to himself, or anybody could put themselves beside him by an answer. */
  const addressed = $derived.by(() => {
    const row = rows.find(({ listed }) => listed.item === open);
    if (row?.listed.kind.type !== 'comment') return null;
    const { on, to } = row.listed.kind;
    const other = to === on ? row.on_author : row.to_author;
    return other === name ? null : other;
  });

  const isPlaced = isCommon();
  const goBack = (event: MouseEvent) => pressBack(event, href);
</script>

<!-- Above the sentences of a name beside the open one: he, and to whom he says it. -->
<header>
  <a class="back" {href} onclick={goBack} aria-label="Back to {name}">
    <Icon name="back" size={18} />
  </a>
  <a class="his" {href} onclick={goBack} tabindex="-1" aria-hidden="true">
    <Bird {name} size={72} grey={rating?.badly} />
  </a>
  {#if addressed}
    <span class="other"><Bird name={addressed} size={48} /></span>
    <span class="spoken">speaks to {addressed}</span>
  {/if}
  {#if name !== board.me}
    <div class="follow"><Follow {board} {source} onfull={(why) => (full = why)} /></div>
  {/if}
  <div class="name">
    <h1 tabindex="-1">{name}</h1>
    {#if isPlaced}
      <span class="placed">
        <span class="swarm">
          <Icon name="swarm" size={12} /><span class="spoken">in </span>{board.swarm}
        </span>
        <span class="rating"><Rated {rating} /></span>
      </span>
    {:else}
      <span class="rating"><Rated {rating} /></span>
    {/if}
    <Offline {board} />
  </div>
  {#if full}<p role="status"><FullNote {full} /></p>{/if}
</header>

<style>
  header {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    padding: 18px 20px 12px 24px;
    box-shadow: inset -1px 0 var(--edge);
  }

  .back {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    margin: 0 6px 0 -8px;
    border-radius: 8px;
    color: var(--text-2);

    &:hover {
      background: var(--hover);
    }
  }

  .his {
    display: block;
  }

  /* They look at each other. */
  .other {
    align-self: flex-end;
    margin-left: 8px;
    transform: scaleX(-1);
  }

  .follow {
    margin-left: auto;
  }

  /* One running text: what does not fit behind the name begins at its left edge. */
  .name {
    flex: 0 0 100%;
    min-width: 0;
    margin-top: 8px;
    padding-left: 30px;
    font-size: 13px;
    line-height: 18px;
    /* With the blank itself 9. */
    word-spacing: 6px;

    > :global(*) {
      word-spacing: normal;
    }

    > :global(span) {
      display: inline-block;
    }
  }

  h1 {
    display: inline;
    outline: 0;
    color: var(--text-1);
    font-size: 22px;
    font-weight: 650;
    letter-spacing: -0.01em;
    line-height: 28px;
    overflow-wrap: anywhere;
  }

  p {
    flex: 0 0 100%;
    margin-top: 6px;
    padding-left: 30px;
    color: var(--text-2);
    font-size: 13px;
    line-height: 18px;
  }

  /* What does not fit behind the name goes below it together. */
  .name > .placed {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0 9px;
    align-items: center;
    max-width: 100%;
  }

  .swarm {
    display: flex;
    gap: 5px;
    align-items: baseline;
    min-width: 0;
    color: var(--text-3);
    overflow-wrap: anywhere;

    /* Or the words would stand on the foot of the sign. */
    > :global(svg) {
      flex: none;
      align-self: center;
    }
  }

  .rating {
    color: var(--text-2);
    font-weight: 500;

    /* Or without a rating a blank line could come. */
    &:empty {
      display: none;
    }
  }

  :global([data-width='narrow']) header {
    padding-inline: 18px 14px;
  }
</style>
