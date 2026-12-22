<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { birdOf } from '../bird/bird';
  import LargeBird from '../bird/LargeBird.svelte';
  import type { Pose } from './pose';
  import { eased, evenly, mix, type Tile } from './ways';

  type Props = {
    name: string;
    from: Pose;
    /** Where he looks at the beginning, in units of the grid. */
    look: [number, number];
    /** Without it he stays as he sat. */
    way?: { to: Pose; tile: Tile; shrunk: number; ms: number };
  };
  let { name, from, look, way }: Props = $props();

  const sideOf = ({ facing }: Pose) => (facing === 'right' ? 1 : -1);
  /** Where the eye is, from the back of the tile to its front, and from its top to its foot. */
  const eyeIn = (pose: Pose) => {
    const by = (pose.eyeX - pose.x) / pose.width;
    return {
      front: pose.facing === 'right' ? by : 1 - by,
      down: (pose.eyeY - pose.y) / pose.height,
    };
  };

  const bird = $derived.by(() => {
    const [to, tile, shrunk, ms] = way
      ? [way.to, way.tile, way.shrunk, way.ms]
      : [from, from, 0, 0];
    const [start, end] = [eyeIn(from), eyeIn(to)];
    const turn = mix(sideOf(from), sideOf(to), eased(ms, 300, 430));
    // Until he turns round the eye stays on its side.
    const front = mix(start.front, end.front, shrunk);
    const unit = Math.min(
      from.unit,
      tile.height * mix(from.unit / from.height, to.unit / to.height, shrunk),
    );
    const looks = 1 - eased(ms, 0, 400);
    const x = tile.width * mix(1 - front, front, (turn + 1) / 2);
    return {
      tile,
      radius: mix(12, tile.width / 4, Math.min(1, 2 * shrunk)),
      x,
      y: tile.height * mix(start.down, end.down, shrunk),
      unit,
      room: (turn > 0 ? x : tile.width - x) / unit,
      look: [look[0] * looks, look[1] * looks] as [number, number],
      // Any narrower, and the head is an edge for a moment.
      turn: Math.sign(turn || 1) * Math.max(0.62, Math.abs(turn)),
      raised: 1 - eased(ms, 50, 330),
      lit: 9 * evenly(ms, 30, 150),
      own: 100 * eased(ms, 150, 270),
      edge: 100 * (1 - eased(ms, 0, 300)),
    };
  });
</script>

<!-- No large ground has a colour, so his own comes when he is small. -->
<svg
  width={bird.tile.width}
  height={bird.tile.height}
  style:left="{bird.tile.x}px"
  style:top="{bird.tile.y}px"
  style:border-radius="{bird.radius}px"
  style:--own="{bird.own}%"
  style:--lit="{bird.lit}%"
  style:--edged="{bird.edge}%"
  style:--colour={birdOf(name).colours.ground}
>
  <g transform="translate({bird.x} {bird.y}) scale({bird.turn} 1)">
    <LargeBird
      {name}
      unit={bird.unit}
      x={0}
      y={0}
      look={bird.look}
      raised={bird.raised}
      room={bird.room}
    />
  </g>
</svg>

<style>
  svg {
    position: absolute;
    overflow: hidden;
    background: color-mix(
      in srgb,
      var(--colour) var(--own),
      color-mix(in srgb, var(--text-1) var(--lit), var(--sheet))
    );
    box-shadow: 0 0 0 1px
      color-mix(in srgb, light-dark(transparent, var(--edge)) var(--edged), transparent);
  }
</style>
