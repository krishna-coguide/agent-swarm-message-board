<script lang="ts" module>
  import type { Pose } from './pose';

  export type Box = { x: number; y: number; width: number; height: number };

  export type Traveller = {
    name: string;
    from: Pose;
    /** `seat`: he stays behind what is left of the table. `head`: the author, at his post. `face`: a
     * small face elsewhere. Without a place he goes with the wall. */
    to: { as: 'seat' | 'head' | 'face'; pose: Pose } | null;
  };

  /** Until everybody is there, in ms. */
  export const PASSAGE_MS = 1400;
</script>

<script lang="ts">
  import { cubicInOut, linear } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import { birdOf } from '../bird/bird';
  import LargeBird from '../bird/LargeBird.svelte';
  import { lookAt } from './look';

  type Props = {
    travellers: Traveller[];
    /** The table, and what becomes of it: the field for the reply, or on the phone the list. */
    table: { from: Box; to: Box; isList: boolean };
    /** The open post, which opens from where the table was. */
    post: Box | null;
  };
  let { travellers, table, post }: Props = $props();

  const passed = new Tween(0, { duration: PASSAGE_MS, easing: linear });
  void passed.set(PASSAGE_MS);

  /** From 0 to 1, beginning at `start` and taking `takes`, in ms. */
  const step = (start: number, takes: number) =>
    cubicInOut(Math.min(1, Math.max(0, (passed.current - start) / takes)));
  const mix = (from: number, to: number, by: number) => from + (to - from) * by;

  const field = $derived.by(() => {
    const { from, to, isList } = table;
    const by = isList ? step(100, 1100) : step(0, 1000);
    // Its foot stays on the floor until it is nearly there.
    const bottom = mix(from.y + from.height, to.y + to.height, isList ? by : step(500, 500));
    const y = mix(from.y, to.y, by);
    return {
      x: mix(from.x, to.x, by),
      y,
      width: mix(from.width, to.width, by),
      height: bottom - y,
      by,
    };
  });

  type Drawn = Pose & { radius: number; look: [number, number]; ground: string; isRaised: boolean };

  /** Down with the table, and always behind it. */
  function seated({ from }: Traveller, to: Pose, author: Pose | undefined): Drawn {
    const by = step(0, 640);
    const across = step(80, 560);
    const unit = from.unit * (to.unit / from.unit) ** by;
    // Measured on the table itself, so that it takes them along.
    const place = (to.eyeX - table.to.x) / table.to.width;
    // The one at the right stays further in until the table is there, or his neck would show beside it.
    const inwards = place > 0.8 ? 0.05 * (1 - step(500, 500)) : 0;
    const at = mix((from.eyeX - table.from.x) / table.from.width, place - inwards, across);
    const eyeX = field.x + field.width * at;
    const eyeY = mix(from.eyeY, field.y - (table.to.y - to.eyeY), by);
    const y = eyeY - mix(from.eyeY - from.y, to.eyeY - to.y, by);
    const seen = lookAt(
      { x: to.eyeX, y: to.eyeY },
      {
        x: (author?.x ?? 0) + (author?.width ?? 0) / 2,
        y: (author?.y ?? 0) + (author?.height ?? 0) / 2,
      },
    );
    const turned = step(500, 700);
    return {
      x: eyeX - mix(from.eyeX - from.x, to.eyeX - to.x, by),
      y,
      width: mix(from.width, to.width, by),
      // Until he sits behind the table the neck reaches the floor and never ends in the air.
      height: (passed.current < 500 ? field.y + field.height : field.y + 30 * (1 - field.by)) - y,
      unit,
      eyeX,
      eyeY,
      facing: passed.current < 450 ? from.facing : to.facing,
      radius: 12 * (1 - by),
      look: [mix(0.45, seen[0], turned), mix(0, seen[1], turned)],
      ground: `color-mix(in srgb, var(--sheet) ${100 * (1 - step(120, 300))}%, transparent)`,
      isRaised: true,
    };
  }

  /** The tile gets square first and then small, and the eye keeps its place in it. */
  function shrinking({ name, from }: Traveller, to: Pose, isAuthor: boolean): Drawn {
    const start = isAuthor ? 300 : 80;
    const by = step(start, 1080);
    const width = from.width * (to.width / from.width) ** by;
    const height = width * (from.height / from.width) ** (1 - cubicInOut(Math.min(1, by * 2.4)));
    let [x, y] = [mix(from.x, to.x, by), mix(from.y, to.y, by)];
    if (isAuthor && post) {
      // First down at the right, and then in from the side under the title.
      const [down, across] = [Math.min(1, by * 1.7), cubicInOut(Math.max(0, (by - 0.45) / 0.55))];
      x = mix(from.x, to.x + (1 - by) * (table.from.x - post.x), across);
      y = mix(from.y, to.y + (1 - by) * (table.from.y - post.y) + (1 - across) * 20, down);
    }
    const inTile = (key: 'eyeX' | 'eyeY', edge: 'x' | 'y', side: 'width' | 'height') =>
      mix((from[key] - from[edge]) / from[side], (to[key] - to[edge]) / to[side], by);
    const own = 100 * step(450, 600);
    return {
      x,
      y,
      width,
      height,
      unit: width * mix(from.unit / from.width, to.unit / to.width, by),
      eyeX: x + width * inTile('eyeX', 'x', 'width'),
      eyeY: y + height * inTile('eyeY', 'y', 'height'),
      facing: by < 0.8 ? from.facing : to.facing,
      radius: 12 * (to.width / 4 / 12) ** by,
      look: [mix(isAuthor ? 0.1 : 0.45, 0, by), 0],
      ground: `color-mix(in oklab, ${birdOf(name).colours.ground} ${own}%, var(--sheet))`,
      isRaised: passed.current < 750,
    };
  }

  const author = $derived(travellers.find(({ to }) => to?.as === 'head')?.to?.pose);

  function drawn(traveller: Traveller): Drawn {
    const { from, to } = traveller;
    if (to?.as === 'seat') return seated(traveller, to.pose, author);
    if (to) return shrinking(traveller, to.pose, to.as === 'head');
    return { ...from, radius: 12, look: [0.45, 0], ground: 'var(--sheet)', isRaised: true };
  }

  /** Whoever has no place goes with the wall, or the table covers him on its way to the list. */
  const goneBy = $derived(table.isList ? Number(field.by < 1) : 1 - step(0, 400));

  const birds = $derived(
    travellers.map((traveller) => ({
      name: traveller.name,
      as: traveller.to?.as,
      bird: drawn(traveller),
    })),
  );
</script>

<!-- A picture of the way from the room into the window. All of it stands in words in the window. -->
<div class="passage" aria-hidden="true">
  {#each birds as { name, as, bird } (name)}
    <svg
      class={{ flies: passed.current > 500 && as && as !== 'seat' }}
      width={bird.width}
      height={Math.max(0, bird.height)}
      style:left="{bird.x}px"
      style:top="{bird.y}px"
      style:border-radius="{bird.radius}px"
      style:background={bird.ground}
      style:opacity={as ? 1 : goneBy}
    >
      <LargeBird
        {name}
        unit={bird.unit}
        x={bird.eyeX - bird.x}
        y={bird.eyeY - bird.y}
        facing={bird.facing}
        look={bird.look}
        raised={bird.isRaised}
      />
    </svg>
  {/each}
  <!-- As the list it has arrived earlier, and the words come up on it. -->
  {#if !table.isList || field.by < 1}
    <div
      class={{ table: true, whole: table.isList }}
      style:left="{field.x}px"
      style:top="{field.y}px"
      style:width="{field.width}px"
      style:height="{field.height}px"
      style:--by="{100 * field.by}%"
      style:border-radius={table.isList
        ? `${30 * (1 - field.by)}px ${30 * (1 - field.by)}px 0 0`
        : `${mix(36, 12, field.by)}px ${mix(36, 12, field.by)}px ${12 * step(500, 500)}px ${12 * step(500, 500)}px`}
    ></div>
  {/if}
</div>

<style>
  .passage {
    position: fixed;
    inset: 0;
    z-index: 2;
    overflow: hidden;
    pointer-events: none;
  }

  svg,
  .table {
    position: absolute;
    overflow: hidden;
  }

  /* In front of those behind it, and behind those who fly once they have left their places. */
  .table {
    z-index: 1;
    background: color-mix(in srgb, var(--field) var(--by), var(--ground));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--edge-strong) var(--by), transparent);

    &.whole {
      background: color-mix(in srgb, var(--list) var(--by), var(--ground));
      box-shadow: none;
    }
  }

  .flies {
    z-index: 2;
  }
</style>
