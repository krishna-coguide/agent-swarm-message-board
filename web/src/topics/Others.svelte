<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { type Snippet, tick, untrack } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import type { Swarm } from '../frame/swarm';
  import Icon from '../parts/Icon.svelte';
  import { topicsOf } from '../router';

  type Props = {
    /** In the order of the side. */
    others: readonly Swarm[];
    /** Another one each time the page is made anew. */
    made: unknown;
    /** While she types. Their place stays free, and nothing moves. */
    isAway: boolean;
    /** All of them stand there, on as many lines as it takes. */
    isUnfolded: boolean;
    onunfold: () => void;
    /** At the foot of the page it is said that nothing can be reached. No name says it once more. */
    isOffline: boolean;
    /** In their place meanwhile, as far behind the number as that gets wider. */
    instead: Snippet;
    /** Comes and goes by itself, behind them. Missing where they stand behind the empty field. */
    news?: Snippet | undefined;
  };
  let { others, made, isAway, isUnfolded, onunfold, isOffline, instead, news }: Props = $props();

  /** Before the first of them, and before what comes by itself. */
  const GAP_PX = 8;

  let roomWidth = $state(0);
  let newsWidth = $state(0);
  let shownWidth = $state(0);
  let moreWidth = $state(0);
  /** By name, because one can go or come while the page is open. */
  const widths = new SvelteMap<string, number>();

  /** Why nobody hears of them, as it was when the row was made. Under her eyes no word comes or goes: it
   * would take a name along. */
  const words = $derived.by((): ReadonlyMap<string, Swarm['word'] | null> => {
    void [made, roomWidth];
    const said = (word: Swarm['word']) => (isOffline && word === 'no connection' ? null : word);
    return untrack(() => new Map(others.map(({ name, word }) => [name, said(word)])));
  });
  /** The widest of what comes by itself always counts, for the same reason. */
  const free = $derived(roomWidth - GAP_PX - (news ? newsWidth + GAP_PX : 0));
  const upTo = (count: number) =>
    others.slice(0, count).reduce((sum, { name }) => sum + (widths.get(name) ?? 0), 0);
  const fits = $derived.by(() => {
    if (upTo(others.length) <= free) return others.length;
    const all = others.map((_, at) => at);
    return all.findLast((count) => upTo(count) + moreWidth <= free) ?? 0;
  });
  const shown = $derived(isUnfolded ? others : others.slice(0, fits));
  const hasMore = $derived(shown.length < others.length);
  /** Beside the longest names. */
  const isTight = $derived(moreWidth > free);
  /** Then what comes by itself lies over the page, if it has no room as it is. */
  const isOver = $derived(
    isTight && (isUnfolded || moreWidth + shownWidth + 2 * GAP_PX > roomWidth),
  );

  /** The field keeps the caret, or it would go, and they would move under her hand. */
  const stay = (event: Event) => !news && event.preventDefault();

  let whole = $state<HTMLElement>();
  /** The observer looks only after the layout. When the field goes this has another width, and on it hangs
   * how many lines it takes. */
  $effect(() => {
    void news;
    if (whole) roomWidth = whole.clientWidth;
  });

  let row = $state<HTMLElement>();
  async function unfold(): Promise<void> {
    const before = shown.length;
    onunfold();
    if (!news) return;
    await tick();
    const came = [...(row?.children ?? [])].slice(before);
    came.find((one) => one instanceof HTMLAnchorElement)?.focus();
  }
</script>

{#snippet said(name: string, word: string | null | undefined)}
  <Icon name="swarm" size={13} /><span>{name}</span>{#if word}<i>{word}</i>{/if}
{/snippet}

<div
  class="others"
  style:min-width="{Math.min(moreWidth, upTo(others.length)) + GAP_PX}px"
  bind:clientWidth={roomWidth}
  bind:this={whole}
>
  <div class="ruler" aria-hidden="true">
    {#each others as { name } (name)}
      <span class="one" bind:offsetWidth={null, (width) => widths.set(name, width ?? 0)}>
        {@render said(name, words.get(name))}
      </span>
    {/each}
    <span class="one" bind:offsetWidth={moreWidth}>{others.length} more</span>
    <span class="longest" bind:offsetWidth={newsWidth}>
      <Icon name="send" size={14} />100 spoke
    </span>
  </div>
  <!-- Not by the width last measured, or it would stand on more lines for a moment when the field goes. -->
  <div
    class="place"
    style:max-width={news && isUnfolded && !isTight ? `calc(100% - ${newsWidth + GAP_PX}px)` : null}
  >
    <nav
      class={{ unfolded: isUnfolded }}
      style:visibility={isAway ? 'hidden' : null}
      aria-label="Topics of other swarms"
      bind:this={row}
    >
      {#each shown as { name, word } (name)}
        {#if word}
          <span class="one unheard" title={words.get(name) ? undefined : word}>
            {@render said(name, words.get(name))}{#if !words.get(name)}<span class="spoken">
                , {word}
              </span>{/if}
          </span>
        {:else}
          <a class="one" href={topicsOf(name)} aria-label="Topics in {name}" onpointerdown={stay}>
            {@render said(name, words.get(name))}
          </a>
        {/if}
      {/each}
      {#if hasMore}
        <button class="one" onpointerdown={stay} onclick={unfold}>
          {others.length - shown.length} more
        </button>
      {/if}
    </nav>
    {#if isAway}{@render instead()}{/if}
  </div>
  {#if news}
    <div class={{ news: true, over: isOver }} bind:offsetWidth={shownWidth}>{@render news()}</div>
  {/if}
</div>

<style>
  .others {
    position: relative;
    display: flex;
    flex: 1;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
  }

  .ruler {
    position: absolute;
    display: flex;
    overflow: hidden;
    width: 0;
    height: 0;
    visibility: hidden;

    > .one,
    > .longest {
      flex: none;
      max-width: none;
      white-space: nowrap;
    }
  }

  /* As the pill that says it. */
  .longest {
    display: flex;
    gap: 4px;
    padding: 0 10px 0 7px;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;
  }

  .place {
    display: grid;
    align-items: center;
    min-width: 0;

    > :global(*) {
      grid-area: 1 / 1;
    }
  }

  nav {
    display: flex;
    min-width: 0;
    margin: 2px 0 2px 8px;
  }

  .unfolded {
    flex-wrap: wrap;
  }

  .news {
    display: flex;
    flex: none;
    align-items: center;
    height: 34px;
  }

  .over {
    position: absolute;
    top: 47px;
    right: 0;
    z-index: 1;
    border-radius: 13px;
    background: var(--sheet);
  }

  .one {
    display: flex;
    flex: none;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    height: 30px;
    padding: 0 9px;
    border-radius: 8px;
    color: var(--text-3);
    font-size: 13.5px;
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
  }

  .unheard {
    color: var(--silent);
  }

  .spoken {
    position: absolute;
    overflow: hidden;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
  }

  :is(a, button):hover {
    background: var(--hover);
    color: var(--text-1);
  }

  i {
    padding-left: 2px;
    font-size: 12.5px;
    font-style: normal;
    font-weight: 400;
  }
</style>
