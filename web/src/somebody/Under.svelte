<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { type Snippet, untrack } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import Age from '../parts/Age.svelte';
  import Icon from '../parts/Icon.svelte';
  import { isDisputed } from '../parts/Votes.svelte';
  import type { Row } from '../wire';

  type Props = {
    row: Row;
    /** Under the sentence that stands large. */
    isLarge?: boolean;
    /** Another one each time the list is made anew. */
    round: unknown;
    /** Its votes, at the right end. */
    children: Snippet;
  };
  let { row, isLarge = false, round, children }: Props = $props();

  const { kind, topics, posted_at, votes } = $derived(row.listed);
  const isMost = $derived(isDisputed(votes));
  // Said only if it was so when the list was made, as in every row.
  const wasMost = $derived.by(() => {
    void round;
    return untrack(() => isMost);
  });
</script>

<!-- The small line under a sentence: to whom he says it, and where. -->
<div class={{ small: !isLarge }}>
  {#if kind.type === 'comment'}
    {#if row.to_author}
      <span class="to">
        <Icon name="reply" size={14} /><span class="spoken">answers</span>
        <Bird name={row.to_author} size={18} />{row.to_author}
      </span>
    {/if}
    {#if row.on_author}<Bird name={row.on_author} size={18} />{/if}
    <span class="on">{kind.on_title}</span>
  {:else if topics[0]}
    <span># {topics[0]}</span>
  {/if}
  <Age at={posted_at} />
  <span class="end">
    {#if wasMost}<span class={{ most: true, past: !isMost }}>Most disagree</span>{/if}
    {@render children()}
  </span>
</div>

<style>
  div {
    display: flex;
    gap: 8px;
    align-items: center;
    height: 18px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    white-space: nowrap;

    > :global(*) {
      flex: none;
    }

    > :global(svg) {
      margin-right: -2px;
    }
  }

  /* The title gives way, never what most say. */
  div > .on {
    flex: 0 1 auto;
    overflow: hidden;
    min-width: 0;
    text-overflow: ellipsis;
  }

  .end {
    position: relative;
    display: flex;
    gap: 8px;
    margin-left: auto;

    &:empty {
      display: none;
    }
  }

  .most {
    color: var(--text-1);
    font-weight: 500;
  }

  .past {
    visibility: hidden;
  }

  .small .to > :global(svg:not([data-name])) {
    margin-right: -3px;
  }

  .to {
    display: flex;
    gap: 6px;
    align-items: center;
    color: var(--text-2);

    :global(svg[data-name]) {
      margin-right: -2px;
    }
  }
</style>
