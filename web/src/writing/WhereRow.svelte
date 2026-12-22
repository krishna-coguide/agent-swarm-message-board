<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Icon from '../parts/Icon.svelte';
  import { intoWords, keepFocus } from '../parts/intoWords';
  import { type Group, type Place, rowOf } from './places';

  type Props = {
    groups: readonly Group[];
    taken: Place | null;
    take: (place: Place) => void;
    /** Back into the line. */
    focus: () => void;
  };
  let { groups, taken, take, focus }: Props = $props();

  let width = $state(0);
  /** So many have room. Counted down from all of them whenever these or the width change. */
  let most = $derived.by(() => {
    void width;
    return groups.reduce((sum, { topics }) => sum + Math.max(1, topics.length), 0);
  });
  const shown = $derived(rowOf(groups, most));

  const fit: Attachment<HTMLElement> = (row) => {
    void [shown, width];
    if (row.scrollWidth > row.clientWidth && most > 1) most -= 1;
  };
</script>

<div
  role="group"
  aria-label="Where?"
  bind:clientWidth={width}
  {@attach fit}
  {@attach keepFocus}
  {@attach intoWords(() => focus())}
>
  {#each shown as { swarm, word, topics } (swarm)}
    {#if word}
      <p>{swarm}<span>{word}</span></p>
    {/if}
    {#each topics as topic (topic)}
      <button
        type="button"
        class={{ taken: taken?.swarm === swarm && taken.topic === topic }}
        aria-label="{topic} in {swarm}"
        onclick={() => take({ swarm, topic })}
      >
        {topic}<span><Icon name="swarm" size={11} />{swarm}</span>
      </button>
    {/each}
  {/each}
</div>

<style>
  div {
    display: flex;
    flex: 1 0 100%;
    order: 1;
    gap: 4px;
    min-height: 44px;
    margin: 8px -2px 0 -13px;
    overflow: hidden;
  }

  button,
  p {
    flex: none;
    height: 44px;
    padding: 6px 13px;
    border-radius: 12px;
    color: var(--text-2);
    font-size: 15.5px;
    font-weight: 500;
    line-height: 20px;
    white-space: nowrap;
  }

  p {
    color: var(--text-3);
  }

  span {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--text-3);
    font-size: 12px;
    font-weight: 400;
    line-height: 15px;
  }

  .taken {
    background: var(--on);
    color: var(--text-1);
    font-weight: 550;
  }
</style>
