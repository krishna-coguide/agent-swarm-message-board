<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { Old } from './cover';
  import type { Pose } from './pose';
  import type { Tile, Traveller } from './ways';

  export type Seated = {
    name: string;
    from: Pose;
    /** Where he looks, in units of the grid. */
    look: [number, number];
  };

  export type Scene = {
    /** Each with his way home, the author first, or without one: he goes with the wall. */
    birds: (Seated & { home: Pick<Traveller, 'home' | 'to' | 'isLarge'> | null })[];
    /** Those at the left. They stay away until all are home, so nobody flies over one. */
    faces: Tile[];
    room: Tile;
    list: Tile;
    /** Of the side only what is not the same in the window: `seen` is that piece. */
    side: Old & { seen: Tile };
    table: Old;
    field: Tile;
    /** At its place in the window, if she has just read it on the table. */
    title: Old | null;
  };
</script>

<script lang="ts">
  import Cover from './Cover.svelte';
  import { at } from './cover';
  import Flying from './Flying.svelte';
  import { eased, evenly, mix, tileAt, waysOf } from './ways';

  let { scene, onend }: { scene: Scene; onend: () => void } = $props();

  const others = $derived(scene.birds.filter(({ home }) => !home));
  // Reckoned once, before anybody moves.
  const travellers = $derived.by(() => {
    const all = scene.birds.flatMap(({ home, ...bird }) => (home ? [{ ...bird, ...home }] : []));
    const ways = waysOf(all, scene.title?.tile ?? null);
    return all.flatMap((traveller, index) => {
      const way = ways[index];
      return way ? [{ ...traveller, way }] : [];
    });
  });

  const within = (tile: Tile, piece: Tile): Tile => ({
    ...tile,
    x: tile.x - piece.x,
    y: tile.y - piece.y,
  });

  function fieldAt(ms: number): Tile & { by: number } {
    const by = eased(ms, 0, 320);
    const [from, to] = [scene.table.tile, scene.field];
    const y = mix(from.y, to.y, by);
    return {
      x: mix(from.x, to.x, by),
      y,
      width: mix(from.width, to.width, by),
      height: mix(from.y + from.height, to.y + to.height, by) - y,
      by,
    };
  }
</script>

<Cover {onend}>
  {#snippet children(ms)}
    {const field = $derived(fieldAt(ms))}
    {#each scene.faces as face (face)}<i {@attach at(face)}></i>{/each}
    <div class="room" style:--wall="{100 * evenly(ms, 0, 80)}%" {@attach at(scene.room)}></div>
    <div class="list" style:opacity={eased(ms, 100, 280)} {@attach at(scene.list)}></div>
    <div class="side" style:opacity={1 - evenly(ms, 80, 170)} {@attach at(scene.side.seen)}></div>
    <div class="piece" {@attach at(scene.side.seen)}>
      <div
        style:opacity={1 - evenly(ms, 0, 80)}
        {@attach at(within(scene.side.tile, scene.side.seen), scene.side.copy)}
      ></div>
    </div>
    <div class="birds" style:z-index={ms > 80 ? 1 : null}>
      {#each others as { name, from, look } (name)}
        <div style:opacity={1 - eased(ms, 0, 100)}><Flying {name} {from} {look} /></div>
      {/each}
      <!-- Whoever has written is drawn last, and she before him: who crosses goes behind them. -->
      {#each travellers.toReversed() as { name, look, way, ...traveller } (name)}
        {const { shrunk, ...tile } = $derived(tileAt(traveller, way, ms))}
        <Flying {name} from={traveller.from} {look} way={{ to: traveller.to, tile, shrunk, ms }} />
      {/each}
    </div>
    <div
      class="field"
      style:left="{field.x}px"
      style:top="{field.y}px"
      style:width="{field.width}px"
      style:height="{field.height}px"
      style:--by="{100 * field.by}%"
      style:--head="{mix(36, 12, field.by)}px"
      style:--foot="{12 * field.by}px"
    ></div>
    <div
      class="words"
      style:opacity={1 - eased(ms, 0, 100)}
      {@attach at(scene.table.tile, scene.table.copy)}
    ></div>
    {#if scene.title}
      <div
        class="title"
        style:opacity={eased(ms, 110, 250)}
        {@attach at(scene.title.tile, scene.title.copy)}
      ></div>
    {/if}
  {/snippet}
</Cover>

<style>
  i,
  div {
    position: absolute;
  }

  i,
  .side {
    background: var(--ground);
  }

  /* The wall closes the gaps between them, and round it lies the page: the fine line of the sheet
     comes with the words. */
  .room {
    border-radius: 12px;
    background: color-mix(in srgb, var(--sheet) var(--wall), var(--ground));
    box-shadow: 0 0 0 8px var(--ground);
  }

  .room,
  .piece {
    pointer-events: auto;
  }

  .list {
    border-radius: 12px 0 0 12px;
    background: var(--list);
  }

  .piece {
    overflow: hidden;
  }

  .birds {
    inset: 0;
  }

  .field {
    border-radius: var(--head) var(--head) var(--foot) var(--foot);
    background: color-mix(in srgb, var(--field) var(--by), var(--ground));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--edge-strong) var(--by), transparent);
  }

  /* Its rounded foot in the page belongs to the table. */
  .words > :global(::before),
  .words > :global(::after) {
    display: none;
  }

  .title {
    z-index: 2;
  }
</style>
