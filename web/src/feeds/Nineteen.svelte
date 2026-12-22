<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { notAtOnce } from '../parts/double';
  import Age from '../parts/Age.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { Follows } from '../wire';
  import { pointsAt } from './pointsAt';
  import SmallSentence from './SmallSentence.svelte';
  import type { Hand, Pressed } from './smallLine';
  import Spot from './Spot.svelte';

  /** Her feeds, when there is no room for one more: she can end one here. */
  type Props = {
    /** In the order in which they stand. One that has ended keeps its place. */
    feeds: readonly { name: string; follows: Follows; openedAt: number | null }[];
    ended: ReadonlyMap<string, Follows>;
    /** The small line says what happens if this one ends. */
    hand: Hand | null;
    running: Pressed | null;
    /** From `End it` itself. A finger has to say first which one it means, and does so on the row. */
    onpoint: (name: string | null) => void;
    onend: (name: string) => void;
    onbringback: (name: string) => void;
  };
  let { feeds, ended, hand, running, onpoint, onend, onbringback }: Props = $props();

  const meant = $derived(hand?.type === 'ends' ? hand.name : null);
  /** The row that her pointer has moved to. */
  let over = $state<string | null>(null);

  const rows: Record<string, HTMLElement> = $state({});

  /** It ends only what the line has said will end, whatever she presses with. */
  function press(name: string, wasSaid: boolean): void {
    if (ended.has(name)) onbringback(name);
    else if (wasSaid) onend(name);
    else onpoint(name);
  }

  /** A finger that scrolls ends in `pointercancel`. */
  function touchElsewhere({ pointerType, target }: PointerEvent): void {
    if (pointerType !== 'touch' || meant === null || running) return;
    if (!(target instanceof Node && rows[meant]?.contains(target))) onpoint(null);
  }
</script>

<svelte:document onpointerup={touchElsewhere} />

<div class="title" aria-hidden="true">Your feeds<span>Last opened</span></div>
<ul aria-label="Your feeds">
  {#each feeds as { name, follows, openedAt } (name)}
    {const isEnded = $derived(ended.has(name))}
    {const isHere = $derived(!isEnded && [over, meant, running?.name].includes(name))}
    <li
      bind:this={rows[name]}
      class={{ here: isHere, ended: isEnded }}
      onpointermove={(event) => {
        if (pointsAt(event)) over = name;
      }}
      onpointerleave={() => (over = null)}
    >
      <!-- With a pointer or the keyboard she is at `End it` itself. -->
      <div
        class="feed"
        role="presentation"
        onclick={() => {
          if (over !== name && !isEnded && !running) onpoint(name);
        }}
      >
        <span class="sign"><Icon name="feed" size={20} /></span>
        <span class="name">
          <b>{name}</b>
          <span class="opened">
            {#if openedAt === null}not opened here{:else}<Age at={openedAt} />{/if}
          </span>
        </span>
        <span class="sentence"><SmallSentence {follows} isShort /></span>
      </div>
      <!-- The second one of two quick taps does not meet what the first has brought. -->
      <div class="spot" {@attach meant === name && over !== name && notAtOnce}>
        <Spot
          word={isEnded ? 'Bring it back' : 'End it'}
          isResting={running !== null}
          isSaid={meant === name}
          onpress={(wasSaid) => press(name, wasSaid)}
          onpoint={(isAt) => onpoint(isAt && !isEnded ? name : null)}
        />
      </div>
    </li>
  {/each}
</ul>

<style>
  .title {
    display: flex;
    justify-content: space-between;
    padding: 14px 14px 5px;
    color: var(--text-3);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 16px;

    span {
      padding-right: 5px;
      font-weight: 400;
    }
  }

  ul {
    padding: 0;
    list-style: none;
  }

  li {
    position: relative;
    border-radius: 11px;
    scroll-margin: 12px 0;
  }

  .here {
    margin-right: 8px;
    background: var(--hover);
  }

  .feed {
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr);
    gap: 3px 14px;
    padding: 12px 20px 12px 14px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;

    @media (hover: none) {
      /* Without it Safari hears no tap. */
      cursor: pointer;
    }
  }

  .here > .feed {
    padding-right: 12px;
  }

  .ended > .feed {
    opacity: 0.4;
  }

  .sign {
    display: grid;
    grid-row: span 2;
    place-items: center;
    width: 36px;
    height: 36px;
  }

  .name {
    display: flex;
    gap: 8px;
    justify-content: space-between;
    line-height: 20px;
  }

  b {
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--text-1);
    font-size: 14.5px;
    font-weight: 500;
  }

  .opened {
    flex: none;
    /* Room for "Bring it back", or a long name would break only when that comes. */
    min-width: 6.2em;
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  :is(.here, .ended) .opened {
    visibility: hidden;
  }

  /* By it she knows which one she ends, so it is never cut. It ends before the button from the start, or it
   * would break only when that comes. */
  .sentence {
    margin-right: 92px;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }

  .spot {
    --high: 32px;
    --side: 13px;
    --round: 8px;

    position: absolute;
    top: calc(50% - var(--high) / 2);
    right: 6px;

    > :global(span) {
      border-radius: var(--round);
    }

    :global(button) {
      height: var(--high);
      padding: 0 var(--side);
      border-radius: inherit;
      color: var(--text-1);
      font-size: 13px;
      font-weight: 500;
      white-space: nowrap;
    }
  }

  .here > .spot > :global(span) {
    background: var(--on);
  }

  li:not(.here, .ended) > .spot {
    opacity: 0;
    pointer-events: none;
  }

  :global(:is([data-width='middle'], [data-width='narrow'], [data-width='phone'])) {
    /* The button stands on the line of the name. */
    .sentence {
      margin-right: 0;
    }

    .spot {
      --high: 28px;
      --side: 11px;
      --round: 7px;

      top: 7px;
    }

    .ended > .spot {
      right: 3px;
    }
  }

  :global([data-width='middle']) {
    :is(.title, .feed) {
      padding-inline: 12px 14px;
    }

    .here > .feed {
      padding-right: 6px;
    }
  }

  :global([data-width='narrow']) {
    :is(.title, .feed) {
      padding-inline: 10px 12px;
    }

    .here > .feed {
      padding-right: 4px;
    }
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) {
    .title span {
      padding-right: 1px;
    }

    .feed {
      column-gap: 12px;
    }
  }

  :global([data-width='phone']) {
    .title {
      padding-inline: 18px;

      span {
        padding-right: 0;
      }
    }

    .feed {
      padding: 13px 18px;
    }

    li {
      border-radius: 12px;
    }

    .here {
      margin-inline: 8px;
    }

    .here > .feed {
      padding-inline: 10px;
    }

    .name {
      line-height: 21px;
    }

    .opened {
      min-width: 6.9em;
    }

    b {
      font-size: 15.5px;
    }

    .spot {
      --high: 32px;
      --side: 13px;
      --round: 8px;

      top: 6px;
      right: 8px;

      :global(button) {
        position: relative;
        font-size: 14.5px;

        /* 44 to the thumb. */
        &::after {
          position: absolute;
          inset: -6px;
          content: '';
        }
      }
    }

    .ended > .spot {
      right: 5px;
    }
  }
</style>
