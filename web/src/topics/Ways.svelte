<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import { type Goal, isSameGoal } from '../jump/light';
  import { isSame, type Place, saysSwarm } from '../jump/places';
  import { ICONS } from '../jump/Places.svelte';
  import { onlyWhatLayThere } from '../jump/pressed';
  import type { Jump } from '../jump/search.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { Typing } from './typing.svelte';

  /** On the phone, above the field: where the letters lead besides the topics of the page. It goes on past
   * the edge, and a thumb can push it. */
  type Props = {
    typing: Typing;
    jump: Jump;
    /** That no topic is called so. */
    none: Snippet;
  };
  let { typing, jump, none }: Props = $props();

  type Way = Goal | 'away' | 'none';
  const SEARCH = { kind: 'search' } as const;
  const isGoal = (way: Way): way is Goal => typeof way !== 'string';
  const { drawn } = $derived(typing);
  const words = $derived(typing.words.trim());
  const places = $derived(jump.list?.places ?? []);
  const first = $derived(places.find(({ kind }) => kind !== 'topic'));
  const pills = $derived.by((): Place[] => {
    const isBeside = (place: Place) => typing.beside !== null && isSame(place, typing.beside);
    return typing.rows.filter((place) => {
      if (place.kind === 'topic') return place.swarm !== typing.swarm || isBeside(place);
      return place === first || place === drawn.members[0] || drawn.late.includes(place);
    });
  });
  const ways = $derived.by((): Way[] => {
    const all: Way[] = [
      ...(drawn.canSearch || typing.willSearch ? [SEARCH] : []),
      // Behind it: that one has stood there since the second letter.
      ...(drawn.isNone ? (['none'] as const) : []),
      ...(typing.away ? (['away'] as const) : []),
      ...pills,
    ];
    const isAhead = (way: Way) =>
      isGoal(way) && ahead?.words === words && isSameGoal(way, ahead.goal);
    return [...all.filter(isAhead), ...all.filter((way) => !isAhead(way))];
  });
  const keyOf = (way: Way) => {
    if (!isGoal(way)) return way;
    return 'name' in way ? `${way.kind} ${way.swarm} ${way.name}` : way.kind;
  };
  const isLit = (way: Goal) => jump.lit !== null && isSameGoal(way, jump.lit);

  /** Where Enter leads. Not every swarm may have answered yet, but if no place fits it will be the first pill:
   * whatever comes later stands behind. */
  const led = $derived<Goal | null>(jump.lit ?? (places.length === 0 ? (pills[0] ?? null) : null));
  /** That, if it had no room in its place, and for which letters. */
  let ahead = $state.raw<{ words: string; goal: Goal } | null>(null);
  /** The letters for which that is decided: what stands stays. */
  let decided: string | null = null;
  let isMoreLeft = $state(false);
  let isMoreRight = $state(false);

  /** What stands at the edge without being whole. */
  const look = (row: HTMLElement) => {
    const { left, right } = row.getBoundingClientRect();
    const [first, last] = [row.firstElementChild, row.lastElementChild];
    // Not by `scrollWidth`: the room behind the last one is not a pill.
    isMoreLeft = first !== null && first.getBoundingClientRect().left < left;
    isMoreRight = last !== null && last.getBoundingClientRect().right > right;
  };
  const measured: Attachment<HTMLElement> = (row) => {
    void ways;
    look(row);
    if (decided === words) return;
    if (typing.isDrawn) decided = words;
    const index = ways.findIndex((way) => isGoal(way) && led !== null && isSameGoal(way, led));
    const pill = row.children[index];
    if (!pill) return;
    const { left, right } = row.getBoundingClientRect();
    const at = pill.getBoundingClientRect();
    // It stands as far ahead as it can.
    if (index === 0) return;
    if (led && (at.left < left || at.right > right)) ahead = { words, goal: led };
  };
  /** After each letter it is at its beginning again. */
  const fromTheStart: Attachment<HTMLElement> = (row) => {
    void words;
    row.scrollLeft = 0;
  };
  const byWidth: Attachment<HTMLElement> = (row) => {
    const seen = new ResizeObserver(() => look(row));
    seen.observe(row);
    return () => seen.disconnect();
  };

  /** The field keeps the focus, or the keyboard would go. */
  const stay = (event: Event) => event.preventDefault();
</script>

<div
  class={{ ways: true, left: isMoreLeft, right: isMoreRight }}
  onscroll={(event) => look(event.currentTarget)}
  {@attach fromTheStart}
  {@attach measured}
  {@attach byWidth}
  {@attach onlyWhatLayThere}
>
  {#each ways as way (keyOf(way))}
    {#if way === 'none'}
      <div class="nothing">{@render none()}</div>
    {:else if way === 'away'}
      <button
        class={{ lit: typing.away?.says === typing.lit }}
        onpointerdown={stay}
        onclick={typing.away?.show}
      >
        {typing.away?.says}
        {typing.away?.arrow}
      </button>
    {:else if way.kind === 'search'}
      <a class={{ search: true, lit: isLit(way) }} href={jump.hrefOf(way)}>Search posts</a>
    {:else if 'name' in way}
      {const isOther = $derived(saysSwarm(way, pills, typing.swarm))}
      <a
        class={{ lit: isLit(way) }}
        href={jump.hrefOf(way)}
        data-place
        aria-label={isOther ? `${way.name} in ${way.swarm}` : undefined}
      >
        {#if way.kind === 'member'}
          <Bird name={way.name} size={18} />
        {:else}
          <Icon name={ICONS[way.kind]} size={18} />
        {/if}
        <span class="name">{way.name}</span>
        {#if isOther}<span class="swarm">{way.swarm}</span>{/if}
      </a>
    {/if}
  {/each}
</div>

<style>
  /* From edge to edge of the screen. */
  .ways {
    --soft: 16px;
    --gap: 8px;

    display: flex;
    align-items: center;
    gap: var(--gap);
    overflow: auto hidden;
    height: 36px;
    margin: 0 -14px 6px;
    padding: 0 18px;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
  }

  .left {
    mask-image: linear-gradient(to right, #0000, #000 var(--soft));
  }

  .right {
    mask-image: linear-gradient(to left, #0000, #000 var(--soft));
  }

  .left.right {
    mask-image: linear-gradient(to right, #0000, #000 var(--soft) calc(100% - var(--soft)), #0000);
  }

  /* No pill, so it keeps more room from the one before it. */
  .nothing {
    flex: none;
    max-width: calc(100% - 132px);
    margin-left: calc(12px - var(--gap));
  }

  a,
  button {
    position: relative;
    display: flex;
    flex: none;
    align-items: center;
    gap: 7px;
    max-width: 100%;
    height: 34px;
    padding: 0 13px;
    border-radius: 17px;
    background: var(--on);
    color: var(--text-1);
    font-size: 14px;
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
  }

  .search {
    color: var(--text-2);
  }

  .lit {
    background: var(--edge-strong);
    color: var(--text-1);
  }

  /* Two long names have no room even alone, and the swarm is never cut. */
  .name {
    overflow: hidden;
    min-width: 0;
    text-overflow: ellipsis;
  }

  .swarm {
    flex: none;
    color: var(--text-3);
    font-weight: 400;
  }

  @media (width <= 375px) {
    .ways {
      --soft: 8px;
      --gap: 6px;
    }

    .nothing {
      max-width: calc(100% - 126px);
    }

    a,
    button {
      gap: 6px;
      padding: 0 10px;
    }
  }
</style>
