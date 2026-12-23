<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { type Snippet, untrack } from 'svelte';
  import Shelf from '../window/Shelf.svelte';
  import Choosing from './Choosing.svelte';
  import Head from './Head.svelte';
  import Nineteen from './Nineteen.svelte';
  import type { Offered } from './offered.svelte';
  import type { Shaping } from './shaping.svelte';

  /** Another sentence makes another one. */
  type Props = {
    shaping: Shaping;
    offered: Offered;
    /** What the list is called. */
    name: string;
    /** Out of the sentence. */
    back: { label: string; go: () => void };
    /** In the head: that the connection is gone. */
    beside?: Snippet;
    /** In the place of both: she has come from no list. */
    title?: Snippet;
    /** In the place of the sentence: she had no room for anything when she came, and only her feeds stand
     * below, also once there is some. */
    instead?: Snippet;
    /** Stands below the rows while they scroll. */
    foot?: Snippet;
    /** What is open beside it. */
    open?: unknown;
    /** When she last looked at a feed in this browser. Null: never. */
    openedAt: (name: string) => number | null;
    /** Escape, with nothing open any more. */
    onleave: () => void;
    /** What the sentence brings. While she chooses, the names stand in its place. */
    children: Snippet;
    /** Instead of it a list that lives, and where more of it comes by itself. */
    living?: Snippet | null;
    end?: unknown;
    more?: () => void;
  };
  let {
    shaping: given,
    offered,
    name,
    back,
    beside,
    title,
    instead,
    foot,
    open = null,
    openedAt,
    onleave,
    children,
    living = null,
    end = null,
    more = () => {},
  }: Props = $props();

  // Taken out of the page, the button under her focus still says that it has lost it.
  const shaping = untrack(() => given);
  let top: Head;
  export function focus(): void {
    top.focus();
  }

  const isChoosing = $derived(shaping.choosing !== null && !instead);
  const hasFeeds = $derived(shaping.needsRoom || instead !== undefined);
  const list = $props.id();
  const places: Record<string, number> = {};

  /** As it was when each came to stand here: no row moves under her hand because another tab opens one. */
  let opened: ReadonlyMap<string, number | null> = new Map();
  function openedThen(name: string): number | null {
    if (!opened.has(name)) opened = new Map([...opened, [name, openedAt(name)]]);
    return opened.get(name) ?? null;
  }
  const others = $derived(
    shaping.others
      .map(([name, follows]) => ({ name, follows, openedAt: openedThen(name) }))
      .sort(
        (a, b) => (a.openedAt ?? Infinity) - (b.openedAt ?? Infinity) || (a.name < b.name ? -1 : 1),
      ),
  );
</script>

{#snippet nothing()}{/snippet}
{#snippet head()}
  <Head bind:this={top} {shaping} {offered} {list} {back} {beside} {title} {onleave} />
{/snippet}

<!-- The names begin at the top each time, and what stood there before is where she left it. -->
<Shelf
  {name}
  beside={nothing}
  head={instead ?? head}
  {foot}
  {open}
  end={living && end}
  {more}
  isSearch={false}
  places={isChoosing ? {} : places}
  place={isChoosing ? 'names' : hasFeeds ? 'feeds' : 'posts'}
>
  {#if isChoosing}
    <Choosing
      {list}
      groups={offered.groups}
      rowsOf={(part) => shaping.rowsOf(part)}
      hand={shaping.hand}
      onpoint={(part) => shaping.point(part && { type: 'adds', part })}
      ontake={(part) => shaping.take(part)}
    />
  {:else if hasFeeds}
    <Nineteen
      feeds={others}
      ended={shaping.ended}
      hand={shaping.hand}
      running={shaping.running}
      isResting={!shaping.takesPresses}
      onpoint={(name) => shaping.point(name === null ? null : { type: 'ends', name })}
      onend={(name) => void shaping.end(name)}
      onbringback={(name) => void shaping.bringBack(name)}
    />
  {:else if living}
    {@render living()}
  {:else}
    {@render children()}
  {/if}
</Shelf>
