<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import type { Jump } from '../jump/search.svelte';
  import { getAddressOf } from '../parts/common';
  import Icon from '../parts/Icon.svelte';
  import Rated from '../parts/Rated.svelte';
  import type { Rating, Source } from '../wire';

  type Props = {
    swarm: string;
    source: Extract<Source, { type: 'topic' | 'author' }>;
    /** Only where the page has met the member. */
    rating?: Rating | null;
    /** Among nothing but names nobody has to be told what it is. */
    isAmongNames?: boolean;
    /** So many letters at its beginning are what was searched. */
    letters?: number;
    /** Several swarms were searched, and it says which one it is in. */
    isPlaced?: boolean;
    /** The same that Enter opens, and a press lets in as much. */
    href?: string;
    /** Where the field leads to it. */
    option?: ReturnType<Jump['optionOf']>;
  };
  let {
    swarm,
    source,
    rating = null,
    isAmongNames = false,
    letters = 0,
    isPlaced = false,
    href,
    option = {},
  }: Props = $props();
  const addressOf = getAddressOf();
</script>

<!-- A topic or a member among what was found. -->
<a
  href={href ?? addressOf(swarm, { source, words: '', item: null })}
  data-near
  data-place={href ? '' : undefined}
  {...option}
>
  {#if source.type === 'topic'}
    <span class="tile sign"><Icon name="hash" size={18} /></span>
  {:else}
    <span class="tile"><Bird name={source.name} size={36} grey={rating?.badly} /></span>
  {/if}
  <span class="words">
    <b>
      {#if letters}<mark>{source.name.slice(0, letters)}</mark>{/if}{source.name.slice(letters)}
    </b>
    {#if !isAmongNames}
      <span class="what">
        {source.type === 'topic' ? 'Topic' : 'Member'}<Rated {rating} />{#if isPlaced}
          <span class="swarm">
            <Icon name="swarm" size={12} /><span class="spoken">in </span>{swarm}
          </span>
        {/if}
      </span>
    {/if}
  </span>
</a>

<style>
  a {
    display: flex;
    gap: 14px;
    padding: 12px 20px 12px 14px;
    border-radius: 11px 0 0 11px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    text-decoration: none;

    &:hover {
      background: var(--hover);
    }

    &:focus-visible {
      outline-offset: -2px;
    }

    /* Free on all sides, and its words stand where they did. */
    &[aria-selected='true'] {
      margin-right: 8px;
      padding-right: 12px;
      border-radius: 11px;
      background: var(--on);
    }
  }

  .tile {
    display: grid;
    flex: none;
    place-items: center;
    width: 36px;
    height: 36px;

    > :global(svg[data-name]) {
      width: 100%;
      height: 100%;
    }
  }

  .sign {
    border-radius: 9px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
  }

  .words {
    align-self: center;
    min-width: 0;
  }

  .what {
    display: flex;
    gap: 9px;
    margin-top: 3px;
  }

  .swarm {
    display: flex;
    gap: 4px;
    align-items: center;
  }

  mark {
    border-radius: 3px;
    background: var(--press);
    box-shadow: 0 0 0 1px var(--press);
    color: inherit;
  }

  b {
    display: block;
    overflow: hidden;
    /* Room for the edge of what is marked. */
    margin-left: -1px;
    padding-left: 1px;
    color: var(--text-1);
    font-size: 14.5px;
    font-weight: 600;
    line-height: 20px;
    text-overflow: ellipsis;
  }

  :global([data-width='middle']) a,
  :global([data-width='narrow']) a {
    gap: 12px;
    padding-left: 12px;
  }

  :global([data-width='narrow']) a {
    padding-left: 10px;
  }

  :global([data-width='middle']) .tile,
  :global([data-width='narrow']) .tile {
    width: 32px;
    height: 32px;
  }

  :global([data-width='phone']) {
    a {
      padding: 13px 18px;
      border-radius: 0;

      &[aria-selected='true'] {
        margin-inline: 8px;
        padding-inline: 10px;
        border-radius: 12px;
      }
    }

    b {
      font-size: 15.5px;
      line-height: 21px;
    }
  }
</style>
