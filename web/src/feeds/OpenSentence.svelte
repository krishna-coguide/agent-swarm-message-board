<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { notAtOnce } from '../parts/double';
  import Shelf from '../window/Shelf.svelte';
  import Choosing from './Choosing.svelte';
  import Head from './Head.svelte';
  import Nineteen from './Nineteen.svelte';
  import type { Offered } from './offered.svelte';
  import type { Shaping } from './shaping.svelte';

  type Props = {
    shaping: Shaping;
    offered: Offered;
    back: { href: string; name: string };
    /** When she last looked at a feed in this browser. Null: never. */
    openedAt: (name: string) => number | null;
    /** Escape, with nothing open any more. */
    onleave: () => void;
    /** What the sentence brings. While she chooses, the names stand in its place. */
    children: Snippet;
  };
  let { shaping, offered, back, openedAt, onleave, children }: Props = $props();

  const list = $props.id();
  const places: Record<string, number> = {};

  /** As it was when each came to stand here: no row moves under her hand because another tab opens one. */
  const opened: Record<string, number | null> = {};
  function openedThen(name: string): number | null {
    if (!Object.hasOwn(opened, name)) opened[name] = openedAt(name);
    return opened[name] ?? null;
  }
  const others = $derived(
    shaping.others
      .map(([name, follows]) => ({ name, follows, openedAt: openedThen(name) }))
      .sort(
        (a, b) => (a.openedAt ?? Infinity) - (b.openedAt ?? Infinity) || (a.name < b.name ? -1 : 1),
      ),
  );
</script>

{#snippet beside()}{/snippet}
{#snippet head()}<Head {shaping} {offered} {list} {back} {onleave} />{/snippet}

<!-- The names begin at the top each time, and what stood there before is where she left it. -->
<Shelf
  name={back.name}
  {beside}
  {head}
  isSearch={false}
  places={shaping.choosing ? {} : places}
  place={shaping.choosing ? 'names' : shaping.needsRoom ? 'feeds' : 'posts'}
>
  {#if shaping.choosing}
    <Choosing
      {list}
      groups={offered.groups}
      rowsOf={(part) => shaping.rowsOf(part)}
      hand={shaping.hand}
      onpoint={(part) => shaping.point(part && { type: 'adds', part })}
      ontake={(part) => shaping.take(part)}
    />
  {:else if shaping.needsRoom}
    <Nineteen
      feeds={others}
      ended={shaping.ended}
      hand={shaping.hand}
      running={shaping.running}
      onpoint={(name) => shaping.point(name === null ? null : { type: 'ends', name })}
      onend={(name) => void shaping.end(name)}
      onbringback={(name) => void shaping.bringBack(name)}
    />
  {:else}
    <!-- The second click of a double one on a name would open the post that has come there. -->
    <div {@attach shaping.done?.type === 'added' && notAtOnce}>{@render children()}</div>
  {/if}
</Shelf>
