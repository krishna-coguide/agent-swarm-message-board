<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Icon from '../parts/Icon.svelte';
  import { intoWords, keepFocus } from '../parts/intoWords';
  import type { Group, Place } from './places';

  type Props = {
    groups: readonly Group[];
    /** Another one with each letter. */
    asked: string;
    taken: Place | null;
    take: (place: Place) => void;
    /** Back into the line. */
    focus: () => void;
    /** They have no room, so one fewer. */
    shorten: () => void;
  };
  let { groups, asked, taken, take, focus, shorten }: Props = $props();

  let width = $state(0);
  const fit: Attachment<HTMLElement> = (row) => {
    void [groups, width];
    if (row.scrollWidth > row.clientWidth) shorten();
  };
  // Both are compared: they come anew with all that the swarms say, and nothing may pull the row back
  // while she scrolls.
  const letters = $derived(asked);
  const takenName = $derived(taken && `${taken.topic} in ${taken.swarm}`);
  const toBeginning: Attachment<HTMLElement> = (row) => {
    void letters;
    row.scrollLeft = 0;
  };
  const keepInSight: Attachment<HTMLElement> = (row) => {
    void [letters, takenName, width];
    row.querySelector('.taken')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
</script>

<div
  role="group"
  aria-label="Where?"
  bind:clientWidth={width}
  {@attach fit}
  {@attach toBeginning}
  {@attach keepInSight}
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
    --row-before: 0px;
    --row-after: 0px;

    display: flex;
    flex: 1 0 100%;
    order: 1;
    gap: 4px;
    min-height: 44px;
    margin: 8px -2px 0 -13px;
    overflow: auto hidden;
    /* What gets the focus or is lit comes in clear of the soft edge. */
    scroll-padding: 0 48px;
    scrollbar-width: none;
    /* On each side as long as something goes on there. Without anything to scroll it does not run. */
    mask-image: linear-gradient(
      to right,
      transparent,
      #000 var(--row-before),
      #000 calc(100% - var(--row-after)),
      transparent
    );
    /* With a time, or the build writes 0s, and it stands at its end from the start. */
    animation:
      before 1s linear both,
      after 1s linear both;
    animation-timeline: scroll(self inline);
    animation-range:
      0 48px,
      calc(100% - 48px) 100%;
  }

  @property --row-before {
    syntax: '<length>';
    inherits: false;
    initial-value: 0px;
  }

  @property --row-after {
    syntax: '<length>';
    inherits: false;
    initial-value: 0px;
  }

  @keyframes before {
    to {
      --row-before: 48px;
    }
  }

  @keyframes after {
    from {
      --row-after: 48px;
    }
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
