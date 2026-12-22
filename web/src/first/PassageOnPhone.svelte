<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { Old } from './cover';
  import type { Seated } from './Passage.svelte';
  import type { Pose } from './pose';
  import type { Tile } from './ways';

  /** `size` of its letters, and how `width` they are together. */
  export type Line = Old & { color: string; size: number; width: number; isOne: boolean };

  export type PhoneScene = {
    /** `to` is his face in the row of the post. */
    author: Seated & { to: Pose };
    others: Seated[];
    table: Old;
    /** Below the room. */
    bar: Old;
    /** Where the title stands on the table, and in its row. */
    title: { from: Tile; to: Tile };
    /** The title itself, which goes up with him. Nothing if she has not read it on the table, or if
     * it breaks in other places there. */
    line: { from: Line; to: Line } | null;
  };
</script>

<script lang="ts">
  import Cover from './Cover.svelte';
  import { at } from './cover';
  import Flying from './Flying.svelte';
  import { HOME_MS, mix, rideAt, smooth } from './ways';

  let { scene, onend }: { scene: PhoneScene; onend: () => void } = $props();

  const top = $derived(scene.table.tile.y);
  // Without what the table hides of him.
  const from = $derived.by(() => {
    const { from } = scene.author;
    return { ...from, height: Math.min(from.height, top - from.y) };
  });

  /** How much smaller the title is in the end. */
  const less = $derived(scene.line ? scene.line.to.size / scene.line.from.size : 1);
  const heights = $derived.by(() => {
    const { from, to } = scene.title;
    // In the middle of its line there.
    return { from: from.y, to: to.y + (to.height - from.height * less) / 2 };
  });
</script>

<Cover {onend}>
  {#snippet children(ms)}
    {const { shrunk, title, sheet, ...tile } = $derived(
      rideAt({ from, to: scene.author.to }, heights, top, ms),
    )}
    <!-- The bar is the window's own, and a press on it counts. -->
    <div class="room" style:bottom="{scene.bar.tile.height}px">
      {#each scene.others as { name, from, look } (name)}
        <Flying {name} {from} {look} />
      {/each}
    </div>
    <div class="author" style:z-index={ms > 80 ? 1 : null}>
      <Flying
        name={scene.author.name}
        {from}
        look={scene.author.look}
        way={{ to: scene.author.to, tile, shrunk, ms }}
      />
    </div>
    <div
      class="sheet"
      style:top="{sheet}px"
      style:--by="{100 * (1 - sheet / top)}%"
      style:--round="{(30 * sheet) / top}px"
    >
      <!-- It stays at the foot, whatever becomes of the sheet above it. -->
      <div
        class="bar"
        style:height="{scene.bar.tile.height}px"
        {@attach (bar) => bar.append(scene.bar.copy)}
      ></div>
    </div>
    <div
      class={{ rest: scene.line }}
      style:opacity={1 - smooth(ms, 0, 80)}
      {@attach at(scene.table.tile, scene.table.copy)}
    ></div>
    {#if scene.line && ms < HOME_MS}
      {const { from, to } = $derived(scene.line)}
      {const by = $derived(smooth(ms, 50, 400))}
      <div
        class="line"
        style:translate="{mix(0, to.tile.x - from.tile.x, smooth(ms, 200, 360))}px {title -
          from.tile.y}px"
        style:scale="{(to.width / from.width) ** by}
        {less ** by}"
        style:color="color-mix(in srgb, {to.color}
        {100 * smooth(ms, 200, 400)}%, {from.color})"
        {@attach at(from.tile, from.copy)}
      ></div>
    {:else if scene.line}
      <!-- Letters of another size are never just as wide. From now on nothing may move. -->
      <div
        class="line"
        style:color={scene.line.to.color}
        {@attach at(scene.line.to.tile, scene.line.to.copy)}
      ></div>
    {/if}
  {/snippet}
</Cover>

<style>
  div {
    position: absolute;
  }

  .room,
  .author {
    inset: 0;
  }

  .room {
    background: var(--ground);
    pointer-events: auto;
  }

  .sheet {
    right: 0;
    bottom: 0;
    left: 0;
    border-radius: var(--round) var(--round) 0 0;
    background: color-mix(in srgb, var(--list) var(--by), var(--ground));
  }

  .bar {
    right: 0;
    bottom: 0;
    left: 0;
  }

  /* They go up by themselves. */
  .rest :global(.words) {
    visibility: hidden;
  }

  .line {
    z-index: 2;
    transform-origin: 0 0;
    white-space: nowrap;
  }
</style>
