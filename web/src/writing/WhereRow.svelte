<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Icon from '../parts/Icon.svelte';
  import { intoWords, keepFocus } from '../parts/intoWords';
  import type { Group, Place } from './places';

  type Props = {
    groups: readonly Group[];
    taken: Place | null;
    take: (place: Place) => void;
    /** Back into the line. */
    focus: () => void;
    /** They have no room, so one fewer. */
    shorten: () => void;
  };
  let { groups, taken, take, focus, shorten }: Props = $props();

  let width = $state(0);
  const fit: Attachment<HTMLElement> = (row) => {
    void [groups, width];
    if (row.scrollWidth > row.clientWidth) shorten();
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
  {#each groups as { swarm, word, topics } (swarm)}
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
    overflow: auto hidden;
    scrollbar-width: none;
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
