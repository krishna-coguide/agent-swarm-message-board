<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy } from 'svelte';
  import { type Goal, isSameGoal } from '../jump/light';
  import { isSame, type Place } from '../jump/places';
  import type { Jump } from '../jump/search.svelte';
  import Icon from '../parts/Icon.svelte';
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
  const count = $derived(words ? `${typing.hits.length} of ${total}` : `${total} topics`);

  const { lit } = $derived(jump);
  const { away, beside, elsewhere, led, unsaid } = $derived(typing);
  const SEARCH = { kind: 'search' } as const;
  const { canSearch, isNone } = $derived(typing.drawn);
  onDestroy(() => typing.forget());
  /** What Enter leads to, if neither the field nor the page nor another pill says so. */
  const more = $derived.by(() => {
    if (!unsaid || typing.isUnsaid(unsaid.name)) return null;
    const hasPill = [elsewhere, beside].some((place) => place && isSame(place, unsaid));
    return hasPill ? null : unsaid;
  });
  const isLit = (goal: Goal) => lit !== null && isSameGoal(goal, lit);
  /** Alone it is all there is to say. */
  const isAlone = $derived(elsewhere !== null && typing.hits.length === 0);
  const leads = (goal: Goal) => isAlone || (led !== null && isSameGoal(goal, led));
  const isAwayLed = $derived(away !== null && typing.isUnsaid(away.says));

  /** Else it is never cut. */
  const isLong = (name: string) => name.length > 9;
  /** So many letters of a long swarm stay in any case: such names mostly differ at the end. */
  const ENDING = 8;

  /** The field keeps the focus. */
  const stay = (event: Event) => event.preventDefault();
  const madeOf = $derived(
    JSON.stringify([
      ...[words, count, away?.says, canSearch, isNone, typing.saysNone, typing.isNowhere],
      ...[beside, elsewhere, led],
    ]),
  );
</script>

{#snippet pill(place: Place)}
  {const isOther = $derived(place.kind !== 'swarm' && place.swarm !== typing.swarm)}
  <a
    class={{ pill: true, leads: leads(place), lit: isLit(place), old: place === beside }}
    data-whole={leads(place) ? undefined : ''}
    href={jump.hrefOf(place)}
    aria-label={isOther ? `${place.name} in ${place.swarm}` : undefined}
  >
    <span class={{ name: true, long: isLong(place.name) }}>
      {place.kind === 'topic' ? '#' : ''}{place.name}
    </span>
    {#if isOther}
      <i>
        <Icon name="swarm" size={12} />
        <span class="stem">{place.swarm.slice(0, -ENDING)}</span><span>
          {place.swarm.slice(-ENDING)}
        </span>
      </i>
    {/if}
  </a>
{/snippet}

<!-- Measured anew with each change. -->
{#key madeOf}
  <div class={{ beside: true, several: within }} {@attach whole}>
    {#if isAlone}
      <!-- It says more than that there is none here. -->
    {:else if words && isNone}
      {const visibility = $derived(typing.saysNone ? null : 'hidden')}
      {#if within}
        <div class="within" style:visibility>
          <None {words} within={typing.isNowhere ? null : within} isAtHead />
        </div>
      {:else}
        <span data-whole style:visibility>No topic is called <b>{words}</b></span>
        <span class="that" style:visibility>No topic is called that</span>
      {/if}
    {:else}
      <span class="count" data-whole="last">{count}</span>
    {/if}
    {#if away}
      <button
        class={{ away: true, leads: isAwayLed }}
        data-whole={isAwayLed ? undefined : 'last'}
        onpointerdown={stay}
        onclick={away.show}
      >
        <span class={{ name: true, long: isLong(away.says) }}>{away.says}</span>
        <i>{away.arrow}</i>
      </button>
    {/if}
    {#if more}{@render pill(more)}{/if}
    {#if elsewhere}{@render pill(elsewhere)}{/if}
    {#if beside}{@render pill(beside)}{/if}
    {#if words && canSearch}
      <a class={{ posts: true, lit: isLit(SEARCH) }} href={jump.hrefOf(SEARCH)}>Search posts</a>
    {/if}
  </div>
{/key}

<style>
  .beside {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 6px;
    min-width: 0;
    /* The same without a button in it: `whole` may hide the last one. */
    height: 32px;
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

  span,
  .within {
    padding: 0 8px 0 4px;
  }

  .beside > .within {
    flex: 0 1 auto;
    min-width: 0;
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
    height: 32px;
    padding: 0 11px;
    border-radius: 8px;
    color: var(--text-2);
    font-weight: 500;
    line-height: 32px;
    text-decoration: none;

    &:hover {
      box-shadow: inset 0 0 0 1px var(--edge-strong);
    }
  }

  .pill,
  .away {
    padding: 0 8px;

    &:not([hidden]) {
      display: flex;
    }
  }

  .away {
    padding-left: 4px;
  }

  .name {
    flex: none;
    padding: 0;
  }

  i {
    flex: none;
    margin-left: 4px;
    color: var(--text-3);
    font-style: normal;
  }

  .pill > i {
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
      padding: 0;
    }
  }

  /* They give way before the number and what is out of sight, and what came late before the others. */
  .beside > .pill[data-whole] {
    flex-shrink: 1e5;

    &.old {
      flex-shrink: 1e10;
    }
  }

  /* It is never hidden. Its name ends in dots once nothing else is left that could give way. Down to six
   * letters it lets the swarm be cut, before its ending. */
  .beside > .leads {
    flex: 0 1 auto;
    overflow: hidden;
    min-width: 0;

    > .long,
    > i,
    .stem {
      flex: 0 1 auto;
      overflow: hidden;
      min-width: 0;
      text-overflow: ellipsis;
    }

    > .long {
      flex-shrink: 1e5;
      min-width: 10ch;
    }
  }

  .posts {
    margin-left: 4px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
  }

  .lit {
    background: var(--on);
    color: var(--text-1);
  }
</style>
