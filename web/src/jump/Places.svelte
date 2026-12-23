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

  export const ICONS: Record<Exclude<Place['kind'], 'member'>, IconName> = {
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
  import type { Snippet } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import Icon from '../parts/Icon.svelte';
  import Rated from '../parts/Rated.svelte';
  import NameLine from './NameLine.svelte';
  import type { Jump } from './search.svelte';
  import { begins, lettersIn, saysSwarm } from './places';

  /** The rows of places and members. Whoever shows them puts the `listbox` round them and the posts. */
  type Props = {
    typed: string;
    /** The members can still be those of the letters before. Then the field leads to none of them but the one
     * that is lit with the new letters too. */
    typedBefore?: string | null;
    places: readonly Place[];
    members: readonly Place[];
    /** The open swarm. Null where all of hers are. */
    swarm: string | null;
    about: (place: Place) => About;
    /** The same that Enter opens. */
    hrefOf: (place: Place) => string;
    optionOf: Jump['optionOf'];
    /** The way to the posts of one letter, below all of them. */
    onposts?: (() => void) | undefined;
  };
  let {
    typed,
    typedBefore = null,
    places,
    members,
    swarm,
    about,
    hrefOf,
    optionOf,
    onposts,
  }: Props = $props();

  const says = (place: Place) => saysSwarm(place, [...places, ...members], swarm);
  const amount = (news: number | 'many') => (news === 'many' ? '50+' : news);

  function spoken(place: Place): string {
    const { voices, news } = about(place);
    const name = says(place) ? `${place.name} in ${place.swarm}` : place.name;
    return [name, voices && `${voices} talking`, news && `${amount(news)} new`]
      .filter(Boolean)
      .join(', ');
  }
</script>

{#snippet marked(name: string, by: string, last: Snippet | null = null)}
  {const [before, letters, after] = $derived(lettersIn(name, by))}
  <!-- prettier-ignore -->
  <b>{before}{#if letters}<mark>{letters}</mark>{/if}{after}{@render last?.()}</b>
{/snippet}

{#if places.length || members.length || onposts}
  <div class="found">
    {#if places.length}
      <div class="places">
        {#each places as place (`${place.kind} ${place.swarm} ${place.name}`)}
          {const { voices, news } = $derived(about(place))}
          <a
            href={hrefOf(place)}
            data-near
            data-place
            aria-label={spoken(place)}
            {...optionOf(place)}
          >
            {#if place.kind === 'member'}
              <Bird name={place.name} size={18} />
            {:else}
              <Icon name={ICONS[place.kind]} size={18} />
            {/if}
            <NameLine
              name={place.name}
              swarm={says(place) ? place.swarm : null}
              {voices}
              news={news ? `${amount(news)}` : null}
              isYou={place.kind === 'inbox'}
            >
              {#snippet drawn(last: Snippet | null)}{@render marked(
                  place.name,
                  typed,
                  last,
                )}{/snippet}
            </NameLine>
          </a>
        {/each}
      </div>
    {/if}
    {#if members.length}
      <div class="members">
        {#each members as member (`${member.swarm} ${member.name}`)}
          {const { rating = null } = $derived(about(member))}
          {const option = $derived(optionOf(member))}
          {const isRow = $derived(typedBefore === null || option['aria-selected'])}
          <a href={hrefOf(member)} data-near data-place {...isRow ? option : {}}>
            <span class="tile"><Bird name={member.name} size={36} grey={rating?.badly} /></span>
            <span class="words">
              {@render marked(
                member.name,
                begins(member.name, typed) ? typed : (typedBefore ?? typed),
              )}
              <span class="what">
                Member<Rated {rating} />{#if says(member)}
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
    {#if onposts}
      <div class="places">
        <!-- A button: the posts come in its place, and the second press of a double one is not for them. -->
        <button
          type="button"
          onmousedown={(event) => event.preventDefault()}
          onclick={onposts}
          {...optionOf({ kind: 'search' })}
        >
          <Icon name="search" size={18} />
          <b>Search posts</b>
        </button>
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
    /* Beside the row on the left. */
    --free: 0px;

    padding: 2px 0 16px;
  }

  .places + .members,
  .members + .places {
    padding-top: 6px;
  }

  /* Whoever comes late to other members stands at their own step. */
  .found:has(> .members:last-child) + :global(.found:has(> .members:first-child)) {
    margin-top: -18px;
  }

  a,
  button {
    display: flex;
    align-items: center;
    margin: 0 8px 0 var(--free);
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

  button {
    width: calc(100% - 8px - var(--free));

    > b {
      margin-block: -1px;
    }
  }

  .places :is(a, button) {
    min-height: 34px;
    padding-block: 7px;
    padding-left: calc(var(--sign-left) - var(--free));

    > :global(svg:first-child) {
      flex: none;
      align-self: start;
      margin: 1px 24px 0 0;
      color: var(--text-3);
    }

    &[aria-selected='true'] > :global(svg:first-child) {
      color: var(--text-1);
    }
  }

  .members a {
    align-items: start;
    gap: var(--tile-gap);
    padding-block: 9px;
    padding-left: calc(var(--tile-left) - var(--free));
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
    --free: 8px;

    a,
    button {
      border-radius: 12px;
    }
  }
</style>
