<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import { fly } from 'svelte/transition';
  import LargeBird from '../bird/LargeBird.svelte';

  type Props = {
    /** Who sat behind the table when the room became the window, at most three. */
    names: string[];
    /** Who has got up since, because what he said stands there now. */
    risen: string[];
    /** The face of whoever wrote the post. They look at it, or down at the line that is written. */
    face: Element | undefined;
    isWriting: boolean;
    /** What the post and its comments lie in, one under the other. */
    page: Element | undefined;
  };
  let { names, risen, face, isWriting, page }: Props = $props();

  const UNIT = 4.4;
  const EYE = 10.2 * UNIT;
  // From the longest beak to the longest crest, and up to the highest one.
  const WIDTH = 46 * UNIT;
  const HEIGHT = 34 * UNIT;
  // They never get smaller and never stand over a word.
  const LEAST_ROOM = 160;
  // Of the width of the field, for one, two and three.
  const PLACES = [[], [0.82], [0.2, 0.82], [0.16, 0.4, 0.84]];

  let edge = $state<HTMLElement>();
  let width = $state(0);
  /** For good: whoever has gone down does not come up again. */
  let isCrowded = $state(false);

  $effect(() => {
    if (!page || !edge) return;
    const [parts, field] = [[...page.children], edge];
    const watch = new ResizeObserver(() => {
      const end = Math.max(...parts.map((part) => part.getBoundingClientRect().bottom));
      if (field.getBoundingClientRect().bottom - end < LEAST_ROOM) isCrowded = true;
    });
    // Lower it gets with the window, and when her answer grows.
    for (const box of [page, ...parts]) watch.observe(box);
    return () => watch.disconnect();
  });

  const birds = $derived(
    names.map((name, at) => ({ name, x: (PLACES[names.length]?.[at] ?? 0) * width })),
  );

  /** The pupil lies on the line from the eye to the face. */
  function lookFrom(x: number): [number, number] {
    if (isWriting || !face || !edge) return [0.1, 0.95];
    const [seen, own] = [face.getBoundingClientRect(), edge.getBoundingClientRect()];
    const across = own.left + x - (seen.left + seen.width / 2);
    const up = own.bottom - EYE - (seen.top + seen.height / 2);
    const far = Math.hypot(across, up);
    // An open eye looks ahead a little by itself.
    return [(1.05 * across) / far - 0.4, (-1.05 * up) / far];
  }

  const sink = (node: Element) =>
    fly(node, { y: HEIGHT, opacity: 1, duration: prefersReducedMotion.current ? 0 : 200 });
</script>

<!-- The field is what is left of the table. They say nothing that is not written in the post. -->
<div aria-hidden="true" bind:this={edge} bind:clientWidth={width}>
  {#each birds as { name, x } (name)}
    {#if !isCrowded && !risen.includes(name)}
      <svg data-seat={name} width={WIDTH} height={HEIGHT} style:left="{x - WIDTH / 2}px" out:sink>
        <LargeBird
          {name}
          raised
          unit={UNIT}
          x={WIDTH / 2}
          y={HEIGHT - EYE}
          facing="left"
          look={lookFrom(x)}
        />
      </svg>
    {/if}
  {/each}
</div>

<style>
  /* Cut off by the upper edge of the field. */
  div {
    position: absolute;
    right: 0;
    bottom: 100%;
    left: 0;
    height: 150px;
    overflow: hidden;
    pointer-events: none;
  }

  svg {
    position: absolute;
    bottom: 0;
  }
</style>
