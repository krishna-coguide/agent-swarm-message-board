<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import { voicesOf } from '../frame/voices';
  import { unturned } from '../markdown/hidden';
  import { addressOf } from '../router';
  import type { Said } from './made.svelte';
  import Piece from './Piece.svelte';
  import { beginningOf, birdSize } from './places';
  import Title from './Title.svelte';
  import type { Typing } from './typing.svelte';

  type Props = {
    board: Board;
    said: Said;
    typing: Typing;
    isPhone: boolean;
    isFirst: boolean;
    at: number;
  };
  let { board, said, typing, isPhone, isFirst, at }: Props = $props();

  const CROWD = 12;
  const SMALL_BIRDS = 8;

  const { topic, row } = $derived(said);
  const voices = $derived(voicesOf(topic));
  /** Without whoever wrote the post, if that is one of them. */
  const others = $derived(voices - Number(topic.recent_authors.includes(row?.listed.author ?? '')));
  const size = $derived(birdSize(voices, isPhone));
  const beginning = $derived(
    isPhone ? '' : unturned(beginningOf(row?.listed.opening ?? null, voices)),
  );
  /** The phone has no side that shows who is there. */
  const birds = $derived(
    isPhone && isFirst && voices >= CROWD
      ? topic.recent_authors.filter((name) => name !== row?.listed.author).slice(0, SMALL_BIRDS)
      : [],
  );
  const hrefOf = (item: number | null) =>
    addressOf(board.swarm, { source: { type: 'topic', name: topic.name }, words: '', item });
</script>

<Piece name={topic.name} href={hrefOf(null)} {typing} look="talking" {voices} {at}>
  {#snippet left()}
    {#if row}
      <!-- The title beside it leads there too. -->
      <a href={hrefOf(row.listed.item)} tabindex="-1" aria-hidden="true">
        <Bird name={row.listed.author} {size} isMuted />
      </a>
    {/if}
  {/snippet}
  {#if row}
    <Title {board} {row} topic={topic.name} />
    {#if beginning}<div class="beginning"><bdi>{beginning}</bdi></div>{/if}
    {#if birds.length}
      <div class="others">
        {#each birds as name (name)}<Bird {name} size={22} isMuted />{/each}
        <span aria-hidden="true">+{others - birds.length}</span>
        <span class="spoken">{others} others</span>
      </div>
    {/if}
  {/if}
</Piece>

<style>
  a {
    position: relative;
    z-index: 1;
  }

  .beginning {
    max-width: 730px;
    margin: 3px 0 2px;
    color: var(--text-2);
    font-size: 15px;
    line-height: 23px;
  }

  .others {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 9px;
    font-size: 13px;

    span {
      margin-left: 3px;
    }
  }
</style>
