<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import { type Place, saysSwarm } from '../jump/places';
  import { ICONS } from '../jump/Places.svelte';
  import { onlyWhatLayThere } from '../jump/pressed';
  import type { Jump } from '../jump/search.svelte';
  import Icon from '../parts/Icon.svelte';
  import None from './None.svelte';
  import type { Typing } from './typing.svelte';
  import Ways from './Ways.svelte';

  /** What stands at the field while somebody types: under it, on the phone above it. */
  type Props = {
    typing: Typing;
    jump: Jump;
    isPhone: boolean;
    /** The swarm whose topics these are, if she is in several. */
    within: string | null;
  };
  let { typing, jump, isPhone, within }: Props = $props();

  const words = $derived(typing.words.trim());
  const { list } = $derived(jump);
  const { drawn } = $derived(typing);
  const places = $derived(list?.places ?? []);
  const all = $derived([...places, ...drawn.members, ...drawn.late]);
  /** The only swarm the sentence is about. On the phone it stands beside the rows, and other words would move
   * them. */
  const only = $derived((isPhone ? drawn.wasNowhere : typing.isNowhere) ? null : within);
  const SEARCH = { kind: 'search' } as const;

  onDestroy(() => typing.forget());

  const keyOf = ({ kind, swarm, name }: Place) => `${kind} ${swarm} ${name}`;
</script>

{#snippet none()}
  <span class={{ none: true, phone: isPhone }} style:visibility={typing.saysNone ? null : 'hidden'}>
    {#if within}<None {words} within={only} hasDots={isPhone} />{:else}No topic is called <b>
        {words}
      </b>{/if}
  </span>
{/snippet}

{#snippet row(place: Place)}
  <a href={jump.hrefOf(place)} data-place {...jump.optionOf(place)}>
    {#if place.kind === 'member'}
      <Bird name={place.name} size={18} />
    {:else}
      <Icon name={ICONS[place.kind]} size={18} />
    {/if}
    <span class="name">{place.name}</span>
    {#if saysSwarm(place, all, typing.swarm)}
      <span class="swarm">
        <Icon name="swarm" size={12} /><span class="spoken">in </span><span>{place.swarm}</span>
      </span>
    {/if}
  </a>
{/snippet}

{#if words && isPhone}
  <Ways {typing} {jump} {none} />
{:else if words && list && (all.length || drawn.canSearch || (drawn.isNone && typing.saysNone))}
  <div class="below" {@attach onlyWhatLayThere}>
    {#if drawn.isNone}{@render none()}{/if}
    <div role="listbox" id={list.id} aria-label="Found">
      {#each [...places, ...drawn.members] as place (keyOf(place))}
        {@render row(place)}
      {/each}
      {#if drawn.canSearch}
        <a href={jump.hrefOf(SEARCH)} {...jump.optionOf(SEARCH)}>
          <Icon name="search" size={18} />
          <span class="name">Search posts</span>
        </a>
      {/if}
      {#each drawn.late as place (keyOf(place))}{@render row(place)}{/each}
    </div>
  </div>
{/if}

<style>
  a {
    display: flex;
    align-items: center;
    color: var(--text-2);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      color: var(--text-1);
    }
  }

  .none {
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    overflow-wrap: anywhere;
  }

  b {
    color: var(--text-1);
    font-weight: 500;
  }

  .below {
    a {
      gap: 11px;
      height: 32px;
      padding: 0 10px;
      border-radius: 7px;

      > :global(svg) {
        flex: none;
        color: var(--text-3);
      }

      &[aria-selected='true'] {
        background: var(--on);
        color: var(--text-1);
      }
    }

    .none {
      display: block;
      padding: 5px 10px 7px 39px;
    }
  }

  .name {
    overflow: hidden;
    min-width: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* The name is worth more. */
  .swarm {
    display: flex;
    flex: 0 1000 auto;
    align-items: center;
    gap: 4px;
    min-width: 0;
    color: var(--text-3);
    font-size: 13px;
    font-weight: 400;

    > :last-child {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .spoken {
    position: absolute;
    overflow: hidden;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
  }

  .phone {
    display: block;
    overflow: hidden;
    color: var(--text-1);
    font-size: 15px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
