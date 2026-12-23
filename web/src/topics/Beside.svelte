<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import { type Goal, isSameGoal } from '../jump/light';
  import type { Place } from '../jump/places';
  import type { Jump } from '../jump/search.svelte';
  import Icon from '../parts/Icon.svelte';
  import { onlyWhatLayThere } from '../jump/pressed';
  import { whole } from '../window/whole';
  import None from './None.svelte';
  import type { Typing } from './typing.svelte';

  /** What stands beside the field at the head of the page. */
  type Props = {
    typing: Typing;
    jump: Jump;
    total: number;
    /** The swarm whose topics these are, if she is in several. */
    within: string | null;
  };
  let { typing, jump, total, within }: Props = $props();

  const words = $derived(typing.words.trim());
  const topics = $derived(total === 1 ? 'topic' : 'topics');
  const count = $derived(words ? `${typing.hits.length} of ${total}` : `${total} ${topics}`);

  const { lit } = $derived(jump);
  const { apart, away, elsewhere, led } = $derived(typing);
  const SEARCH = { kind: 'search' } as const;
  const { isNone } = $derived(typing.drawn);
  /** At the right end it moves nobody, so it waits for nobody. */
  const canSearch = $derived(typing.drawn.canSearch || typing.willSearch);
  onDestroy(() => typing.forget());
  const isLit = (goal: Goal) => lit !== null && isSameGoal(goal, lit);
  /** Not state: the letters for which it stood alone. */
  let alone: string | null = null;
  /** Alone it is all there is to say. An older topic of this swarm can come behind it, and no number then: it
   * would push it away. */
  const isAlone = $derived.by(() => {
    if (!elsewhere) alone = null;
    else if (typing.hits.length === 0) alone = words;
    return elsewhere !== null && alone === words;
  });
  const leads = (goal: Goal) =>
    [led, isAlone ? elsewhere : null].some((one) => one !== null && isSameGoal(goal, one));
  /** Nobody stands there but who came too late for the light, and that is no topic. */
  const isStillNone = $derived(
    isNone && apart.every((place) => place === typing.late && !leads(place)),
  );
  const isAwayLed = $derived(away !== null && typing.isUnsaid(away.says));

  const isShort = $derived(within !== null && !words);

  /** Else it is never cut. */
  const isLong = (name: string) => name.length > 9;
  /** So many letters of a long swarm stay in any case: such names mostly differ at the end. */
  const ENDING = 8;

  /** `whole` measures again only if a word has changed, and this one takes no room. The name itself may not be
   * made anew: she may be pressing it. */
  const again = (isLed: boolean) => (isLed ? ' ' : '');

  /** The field keeps the focus. */
  const stay = (event: Event) => event.preventDefault();
</script>

{#snippet pill(place: Place)}
  {const isOther = $derived(place.kind !== 'swarm' && place.swarm !== typing.swarm)}
  <a
    class={{ pill: true, leads: leads(place), lit: isLit(place) }}
    data-whole={leads(place) ? undefined : ''}
    href={jump.hrefOf(place)}
    data-place
    aria-label={isOther ? `${place.name} in ${place.swarm}` : undefined}
  >
    <span class="ground">
      {#if place.kind === 'member'}<Bird name={place.name} size={18} />{/if}
      <span class={{ name: true, long: isLong(place.name) }}>
        {place.kind === 'topic' ? '#' : ''}{place.name}
      </span>
      {again(leads(place))}
      {#if isOther}
        <i>
          <Icon name="swarm" size={12} />
          <span class="stem">{place.swarm.slice(0, -ENDING)}</span><span>
            {place.swarm.slice(-ENDING)}
          </span>
        </i>
      {/if}
    </span>
  </a>
{/snippet}

<!-- What stands there stays, or a press on it would be lost. Short it is as wide as what stands in it, and
  the line around it is measured. -->
<div
  class={{ beside: true, several: within, short: isShort }}
  {@attach !isShort && whole}
  {@attach onlyWhatLayThere}
>
  {#if isAlone}
    <!-- It says more than that there is none here. -->
  {:else if words && isStillNone}
    {const visibility = $derived(typing.saysNone ? null : 'hidden')}
    {#if within}
      <div class="within" style:visibility>
        <None {words} within={typing.drawn.wasNowhere ? null : within} isAtHead />
      </div>
    {:else}
      <span data-whole style:visibility>No topic is called <b>{words}</b></span>
      <span class="that" style:visibility>No topic is called that</span>
    {/if}
  {:else}
    <span class="count" data-whole="last">{count}</span>
    {#if within && !words}<span class="here" data-whole>in {within}</span>{/if}
  {/if}
  {#if away}
    <button
      class={{ away: true, leads: isAwayLed, lit: away.says === typing.lit }}
      data-whole={isAwayLed ? undefined : 'last'}
      onpointerdown={stay}
      onclick={away.show}
    >
      <span class="ground">
        <span class={{ name: true, long: isLong(away.says) }}>{away.says}</span>
        {again(isAwayLed)}
        <i>{away.arrow}</i>
      </span>
    </button>
  {/if}
  {#each apart as place (jump.hrefOf(place))}{@render pill(place)}{/each}
  {#if words && canSearch}
    <a class={{ posts: true, lit: isLit(SEARCH) }} href={jump.hrefOf(SEARCH)}>
      <span class="ground">Search posts</span>
    </a>
  {/if}
</div>

<style>
  .beside {
    display: flex;
    flex: 1;
    align-items: center;
    min-width: 0;
    /* Whoever stands first brings the room before it along. */
    margin-left: -6px;
    /* As the field, also where it stands at the top of several lines. */
    height: 34px;
    color: var(--text-3);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;

    > * {
      flex: none;
    }

    > [data-whole] {
      flex: 0 1 auto;
      overflow: hidden;
      min-width: 0;
    }

    > .that {
      display: none;
    }

    > :global([hidden] + .that) {
      display: block;
    }
  }

  .beside > span,
  .within {
    padding: 0 8px 0 10px;
  }

  .beside > .within {
    flex: 0 1 auto;
    min-width: 0;
  }

  /* Her other swarms stand behind it, and keep the room that '7 more' needs. */
  .short {
    flex: 0 1 auto;

    /* A word's room from the number. */
    > .here {
      margin-left: -4px;
      padding-left: 0;
    }
  }

  /* It keeps its place, however long the sentence before it is. */
  .several > .posts {
    margin-left: auto;
  }

  b {
    color: var(--text-1);
    font-weight: 500;
  }

  a,
  button {
    display: flex;
    height: 32px;
    color: var(--text-2);
    font-weight: 500;
    line-height: 32px;
    text-decoration: none;

    &:hover > .ground {
      box-shadow: inset 0 0 0 1px var(--edge-strong);
    }

    /* A part that Enter has come to has just lost its `data-whole`, so `whole` does not show it again. */
    &:global([hidden]):not(.leads) {
      display: none;
    }
  }

  /* The room before it belongs to it, and what gives way shrinks to nothing. What is left would cut the one
   * beside it too, and `whole` hides all that is cut. */
  .ground {
    display: flex;
    flex: none;
    margin-left: 6px;
    padding: 0 8px;
    border-radius: 8px;
  }

  .ground > :global(svg) {
    flex: none;
    align-self: center;
    margin-right: 7px;
  }

  .name {
    flex: none;
  }

  i {
    flex: none;
    margin-left: 4px;
    color: var(--text-3);
    font-style: normal;
  }

  .pill i {
    display: flex;
    align-items: center;
    margin-left: 6px;
    font-weight: 400;

    > :global(svg) {
      flex: none;
      margin-right: 4px;
    }

    > span {
      flex: none;
    }
  }

  /* One after the other: the last pill first, the number last of them all, and the name to which Enter leads
   * only then. A share of less than a pixel is not cut. */
  .beside {
    > .away[data-whole] {
      flex-shrink: 1e10;
    }

    > .count {
      flex-shrink: 1e5;
    }

    > .here {
      flex-shrink: 1e10;
    }

    > .pill[data-whole] {
      flex-shrink: 1e15;
    }

    > .pill ~ .pill[data-whole] {
      flex-shrink: 1e20;
    }

    > .pill ~ .pill ~ .pill[data-whole] {
      flex-shrink: 1e25;
    }
  }

  /* It is never hidden. Its name ends in dots once nothing else is left that could give way. Down to six
   * letters it lets the swarm be cut, before its ending. */
  .beside > .leads {
    &,
    > .ground,
    .long,
    i,
    .stem {
      flex: 0 1 auto;
      overflow: hidden;
      min-width: 0;
      text-overflow: ellipsis;
    }

    .long {
      flex-shrink: 1e5;
      min-width: 10ch;
    }
  }

  .posts > .ground {
    margin-left: 10px;
    padding: 0 11px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
  }

  .several > .posts > .ground {
    margin-left: 6px;
  }

  .lit {
    color: var(--text-1);

    > .ground {
      background: var(--on);
    }
  }
</style>
