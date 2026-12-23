<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { IconName } from '../parts/Icon.svelte';
  import type { Rating } from '../wire';
  import type { Place } from './places';

  /** What the side says of it. Never both numbers. */
  export type About = {
    /** Who is talking there. */
    voices?: number;
    news?: number | 'many';
    /** Of a member, where the page has met him. */
    rating?: Rating | null;
  };

  const ICONS: Record<Exclude<Place['kind'], 'member'>, IconName> = {
    topic: 'hash',
    feed: 'feed',
    swarm: 'swarm',
    inbox: 'inbox',
    all: 'feed',
    following: 'feed',
    topics: 'hash',
  };
</script>

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import Icon from '../parts/Icon.svelte';
  import Rated from '../parts/Rated.svelte';
  import type { Goal } from './light';
  import { optionOf } from './option';
  import { lettersIn } from './places';

  /** The rows of places and members. Whoever shows them puts the `listbox` round them and the posts. */
  type Props = {
    /** Its id. */
    list: string;
    typed: string;
    places: readonly Place[];
    members: readonly Place[];
    lit: Goal | null;
    /** The open swarm. Null where all of hers are. */
    swarm: string | null;
    about: (place: Place) => About;
    /** The same that Enter opens. */
    hrefOf: (place: Place) => string;
  };
  let { list, typed, places, members, lit, swarm, about, hrefOf }: Props = $props();

  /** What a swarm has says which one that is, if it is another one or both have one of that name. */
  const saysSwarm = (place: Place) =>
    ['topic', 'member', 'feed'].includes(place.kind) &&
    (place.swarm !== swarm ||
      [...places, ...members].some(
        (other) => other.kind === place.kind && other.name === place.name && other !== place,
      ));
  const amount = (news: number | 'many') => (news === 'many' ? '50+' : news);

  function spoken(place: Place): string {
    const { voices, news } = about(place);
    const name = saysSwarm(place) ? `${place.name} in ${place.swarm}` : place.name;
    return [name, voices && `${voices} talking`, news && `${amount(news)} new`]
      .filter(Boolean)
      .join(', ');
  }
</script>

{#snippet marked(name: string)}
  {const [before, letters, after] = $derived(lettersIn(name, typed))}
  <!-- prettier-ignore -->
  <b>{before}{#if letters}<mark>{letters}</mark>{/if}{after}</b>
{/snippet}

{#if places.length || members.length}
  <div class="found">
    {#if places.length}
      <div class="places">
        {#each places as place (`${place.kind} ${place.swarm} ${place.name}`)}
          {const { voices, news } = $derived(about(place))}
          <a href={hrefOf(place)} aria-label={spoken(place)} {...optionOf(list, place, lit)}>
            {#if place.kind === 'member'}
              <Bird name={place.name} size={18} />
            {:else}
              <Icon name={ICONS[place.kind]} size={18} />
            {/if}
            {@render marked(place.name)}
            {#if saysSwarm(place)}
              <span class="swarm"><Icon name="swarm" size={13} /><span>{place.swarm}</span></span>
            {/if}
            {#if voices}<span>{voices}</span>{/if}
            {#if news}
              <span class={{ news: true, you: place.kind === 'inbox' }}>{amount(news)}</span>
            {/if}
          </a>
        {/each}
      </div>
    {/if}
    {#if members.length}
      <div class="members">
        {#each members as member (`${member.swarm} ${member.name}`)}
          {const { rating = null } = $derived(about(member))}
          <a href={hrefOf(member)} {...optionOf(list, member, lit)}>
            <span class="tile"><Bird name={member.name} size={36} grey={rating?.badly} /></span>
            <span class="words">
              {@render marked(member.name)}
              <span class="what">
                Member<Rated {rating} />{#if saysSwarm(member)}
                  <span class="swarm">
                    <Icon name="swarm" size={12} /><span class="spoken">in </span>
                    <span>{member.swarm}</span>
                  </span>
                {/if}
              </span>
            </span>
          </a>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style>
  /* All words begin where those of a post do. */
  .found {
    --sign-left: 22px;
    --tile-left: 14px;
    --tile: 36px;
    --tile-gap: 14px;

    padding: 2px 0 16px;
  }

  .places + .members {
    padding-top: 6px;
  }

  a {
    display: flex;
    align-items: center;
    margin-right: 8px;
    padding-right: 10px;
    border-radius: 9px;
    color: var(--text-2);
    text-decoration: none;

    &:is(:hover, [aria-selected='true']) {
      color: var(--text-1);
    }

    &[aria-selected='true'] {
      background: var(--on);
    }
  }

  .places a {
    height: 34px;
    padding-left: var(--sign-left);

    > :global(svg:first-child) {
      flex: none;
      margin-right: 24px;
      color: var(--text-3);
    }

    &[aria-selected='true'] > :global(svg:first-child) {
      color: var(--text-1);
    }

    > span {
      display: flex;
      flex: none;
      align-items: center;
      gap: 4px;
      margin-left: 8px;
      color: var(--text-3);
      font-size: 13px;
      font-variant-numeric: tabular-nums;
    }

    /* The name is worth more. */
    > .swarm {
      flex: 0 1000 auto;
      min-width: 0;

      > :last-child {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }

    > .news {
      margin-left: auto;
      padding-left: 8px;
    }

    > .you {
      color: var(--you-text);
    }
  }

  .members a {
    align-items: start;
    gap: var(--tile-gap);
    padding-block: 9px;
    padding-left: var(--tile-left);
  }

  .tile {
    flex: none;
    /* In the middle of a name and one line. */
    margin-top: calc((38px - var(--tile)) / 2);

    > :global(svg) {
      width: var(--tile);
      height: var(--tile);
    }
  }

  .words {
    min-width: 0;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;

    > b {
      display: block;
      margin-block: -1px;
      color: var(--text-1);
      font-size: 14.5px;
      line-height: 20px;
    }
  }

  /* A swarm that has no room beside the rest stands below it, whole. */
  .what {
    display: flex;
    flex-wrap: wrap;
    column-gap: 9px;

    > .swarm {
      display: flex;
      gap: 4px;
      min-width: 0;
      overflow-wrap: anywhere;
      text-wrap: balance;

      > :global(svg) {
        flex: none;
        margin-top: 3px;
      }
    }
  }

  b {
    overflow: hidden;
    min-width: 0;
    /* Room for the edge of what is marked. */
    margin-left: -1px;
    padding: 1px 0 1px 1px;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  mark {
    border-radius: 3px;
    background: var(--press);
    box-shadow: 0 0 0 1px var(--press);
    color: var(--text-1);
  }

  :global([data-width='middle']) .found {
    --sign-left: 14px;
    --tile-left: 12px;
    --tile: 32px;
    --tile-gap: 12px;
  }

  :global([data-width='narrow']) .found {
    --sign-left: 12px;
    --tile-left: 10px;
    --tile: 32px;
    --tile-gap: 12px;
  }

  :global([data-width='phone']) .found {
    --sign-left: 26px;
    --tile-left: 18px;
  }
</style>
