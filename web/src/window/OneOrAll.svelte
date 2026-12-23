<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { isRepeated, onlyFirst } from '../parts/double';
  import { addressOf, searchIn } from '../router';
  import type { Hits } from './hits.svelte';

  type Props = {
    /** She is in this one, and has others. */
    swarm: string;
    hits: Hits;
    /** What she reads beside it: only the list changes. */
    open: number | null;
    /** She goes on typing in the field. */
    ongo: () => void;
    /** What is new, where the head has no place for it. The way stays where it is, or she would press the
     * wrong one. */
    fresh?: Snippet;
  };
  let { swarm, hits, open, ongo, fresh }: Props = $props();

  /** So much is left for the sentence, and between it and the way. */
  const SENTENCE_PX = 120;
  const GAP_PX = 14;
  const LEAST_GAP_PX = 8;

  const isInAll = $derived(hits.searched.isInAll);
  const words = $derived(hits.words);

  let room = $state(0);
  let needed = $state<Record<string, number>>({});
  const only = $derived(`Search only ${swarm}`);
  /** By name and width alone, or it would change under her hand. */
  const isNamed = $derived((needed[only] ?? 0) + GAP_PX + SENTENCE_PX <= room);
  const here = $derived(`Only in ${swarm}`);
  const way = $derived(!isInAll ? 'Search all swarms' : isNamed ? only : 'Search this swarm');
  /** Beside 'this swarm' a name would be taken for it. */
  const texts = $derived.by(() => {
    const { keepsLine, lines, shortLine } = hits;
    if (!isInAll || !keepsLine || shortLine === null) return [];
    return isNamed ? [...lines, shortLine] : [shortLine];
  });
  /** The way keeps its place. */
  const isBelow = $derived(!isInAll && (needed[here] ?? 0) + GAP_PX + (needed[way] ?? 0) > room);
  const left = $derived(room - (needed[way] ?? 0) - LEAST_GAP_PX);
  const text = $derived(texts.find((text) => (needed[text] ?? 0) <= left) ?? texts.at(-1));
  const href = $derived(
    isInAll
      ? addressOf(swarm, { source: { type: 'swarm' }, words, item: open })
      : searchIn(swarm, words, swarm, open),
  );

  function press(event: MouseEvent): void {
    // The other way lies at the same place by then.
    if (isRepeated()) return event.preventDefault();
    const { ctrlKey, metaKey, shiftKey, altKey } = event;
    // With one of these keys it opens elsewhere, and she stays here.
    if (!(ctrlKey || metaKey || shiftKey || altKey)) ongo();
  }
</script>

<!-- From the search in all swarms to that in this one, and back. The same whatever is found, so it stands
     still while she types. -->
<p>
  <span
    class={{ below: isBelow, covered: fresh && !isBelow }}
    role={isInAll ? 'status' : undefined}
  >
    {isInAll ? text : here}
  </span>
  <a
    {href}
    aria-label={isInAll && !isNamed ? `Search this swarm, ${swarm}` : undefined}
    onmousedown={onlyFirst}
    onclick={press}
  >
    {way}
  </a>
  {#if fresh}<span class="fresh">{@render fresh()}</span>{/if}
</p>
<div class="measure" aria-hidden="true">
  <div bind:clientWidth={room}></div>
  {#each new Set([only, way, here, ...texts]) as text (text)}
    <span class={{ way: text === only || text === way }} bind:offsetWidth={needed[text]}>
      {text}
    </span>
  {/each}
</div>

<style>
  p {
    position: relative;
    display: flex;
    flex: none;
    flex-wrap: wrap;
    padding: 0 20px 12px 24px;
    box-shadow: inset -1px 0 var(--edge);
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  a,
  .way {
    font-weight: 500;
  }

  a {
    position: relative;
    margin-left: auto;
    color: var(--text-1);
    text-decoration: none;

    /* Larger to the finger than the words. */
    &::after {
      position: absolute;
      inset: -4px -7px;
      content: '';
    }
  }

  .below {
    flex-basis: 100%;
    order: 1;
  }

  .covered {
    visibility: hidden;
  }

  .fresh {
    position: absolute;
    top: 0;
  }

  .measure {
    flex: none;
    height: 0;
    overflow: hidden;
    padding: 0 20px 0 24px;
    visibility: hidden;
    font-size: 13px;

    span {
      display: inline-block;
      white-space: nowrap;
    }
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) {
    p {
      padding: 0 14px 7px 20px;

      > :is(a, span:not(.fresh)) {
        margin-block: 4px;
      }
    }

    .measure {
      padding: 0 14px 0 20px;
    }
  }

  :global([data-width='narrow']) :is(p, .measure) {
    padding-inline: 18px 12px;
  }

  :global([data-width='phone']) {
    p {
      /* Above the big word, which comes and goes. */
      order: -1;
      padding: 0 18px 14px;
      box-shadow: none;
    }

    .measure {
      padding: 0 18px;
    }

    /* As high as a row of the finger, between the field and the first result. */
    a::after {
      inset-block: -12px -14px;
    }
  }
</style>
