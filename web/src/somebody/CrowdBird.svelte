<script lang="ts">
  import { birdOf, INK, onPage, WHITE, wingOf } from '../bird/bird';
  import { inRow, mixed } from './shades';
  import type { Pose, Standing } from './wall';

  type Props = {
    standing: Standing;
    isBadly: boolean;
    /** Only the reader's own bird has a name: she finds herself in the crowd. */
    me: string | null;
    /** While a sentence is held. */
    pose: Pose | undefined;
    /** In ms, while the crowd arrives. */
    delay: number | undefined;
  };
  let { standing, isBadly, me, pose, delay }: Props = $props();

  const BODY =
    'M29 20.5 A11 11 0 1 0 8 24.5 C9.5 29 8 34 3 41 C-.5 46 -2 54 -2 64 V1400 H28.5 V56 C28.5 50 28 46 27 41 C25.5 36 25.5 32 26.5 28 A11 11 0 0 0 29 20.5Z';
  /** Crest and beak. */
  const SHAPES = [
    ['M22 11 C20 6 16.5 3 11.5 2 C12.5 6 11.5 9 10 14Z', 'M27 17 L34.5 20.5 L27 24Z'],
    ['', 'M27 18.3 L39 20.3 L27 22.8Z'],
    ['M20 9.5 A5.5 5.5 0 1 0 9.5 13.5Z', 'M27 14.5 L36.5 20.5 L27 26.5Z'],
    [
      'M17 12 C12 9 7 7.5 1.5 8.5 C6 10.5 8 13.5 9 18Z',
      'M26 14 C33 13.5 37 17 35.5 25.5 C33.5 22.5 31 23.5 26 25Z',
    ],
    [
      'M22 11 C21 6 24 2 29 2.5 A2.6 2.6 0 0 1 28.5 7.3 C26 7.5 25 9 25 12Z',
      'M27 16 L40 20.8 L27 24.5Z',
    ],
    ['', 'M27 16 L38 20.8 L27 24.5Z'],
    [
      'M20 10.5 C13 7 6 9 0 17 C6 15 9 16 10 20Z',
      'M26 15.5 C34 16 39 20 39 30 C36 24.5 32 23 26 23.5Z',
    ],
    [
      'M24 11 C24 6 22.5 3 20 .5 C19 3 18.5 4 17.5 5 C16.5 3.5 15 2.5 12.5 2 C12.8 4.5 12.6 6 12 7.3 C10.5 6.5 8.5 6.2 6.5 6.6 C8 9 8.5 12 9 16Z',
      'M27 17 L35 20.5 L27 24Z',
    ],
  ] as const;
  // So small, the wing lies whole on the side.
  const FOLDED =
    'M9.5 30.5 C14.5 33.5 17 39.5 16 46.5 C14.8 55 9.5 63 2.5 70 C.2 62 .4 52.5 3.2 44.5 C5 39.5 7.2 35 9.5 30.5Z';

  const { x, y, scale, depth, isTurned } = $derived(standing);
  const own = $derived(me === null ? null : birdOf(me));
  const [crest, beak] = $derived(
    own ? [own.crest.shape, own.beak.shape] : (SHAPES[standing.shape] ?? SHAPES[0]),
  );
  // At rest whoever rates the name badly has turned away.
  const shown = $derived(pose ?? (isTurned ? 'turned' : 'rests'));
</script>

{#snippet shape()}<path d={BODY} /><path d={crest} /><path d={beak} />{/snippet}

<g
  transform="translate({x} {y}) scale({scale})"
  style:--resting={inRow(depth, isBadly)}
  style:--standing={mixed(0.5 + 0.12 * (y / 900), isBadly)}
  style:--waiting={mixed(0.09, isBadly)}
>
  <g class={{ coming: delay !== undefined }} style:--delay={delay && `${delay}ms`}>
    <g class={['bird', shown]}>
      <g transform="translate(-18.5 -20.5)">
        <g class="edge" stroke-width={(2 * Math.min(2, scale * 1.1)) / scale}>{@render shape()}</g>
        <g class="body">{@render shape()}</g>
        {#if own}
          <path class="wing" d={FOLDED} style:fill={onPage(wingOf(me ?? '').colour)} />
          <g class="eye">
            <circle cx="21.5" cy="19.5" r="2.9" fill={WHITE} />
            <circle cx="21.9" cy="19.5" r="1.75" fill={INK} />
          </g>
        {/if}
      </g>
    </g>
  </g>
</g>

<style>
  .bird {
    --body: var(--resting);
    --edge: var(--list);

    transition: transform 0.18s cubic-bezier(0.4, 0, 0.2, 1);
  }

  .stands {
    --body: var(--standing);
  }

  .waits {
    --body: var(--waiting);
  }

  .turned {
    --body: var(--list);
    --edge: var(--outline);

    transform: scaleX(-1);
  }

  .edge {
    fill: var(--body);
    stroke: var(--edge);
    stroke-linejoin: round;
    transition:
      fill 0.18s,
      stroke 0.18s;
  }

  .body {
    fill: var(--body);
    transition: fill 0.18s;
  }

  .wing,
  .eye {
    transition: opacity 0.18s;
  }

  .waits .wing {
    opacity: 0.3;
  }

  .waits .eye {
    opacity: 0;
  }

  .coming {
    animation: come 0.3s var(--delay) cubic-bezier(0.2, 0.8, 0.2, 1) backwards;

    /* Everybody comes looking at the name. Then, once, some turn away. */
    .turned {
      animation: look 0.18s 0.72s cubic-bezier(0.4, 0, 0.2, 1) backwards;

      .edge,
      .body {
        animation: fill 0.18s 0.72s backwards;
      }
    }
  }

  @keyframes come {
    from {
      transform: translateX(-24px);
      opacity: 0;
    }
  }

  @keyframes look {
    from {
      transform: none;
    }
  }

  @keyframes fill {
    from {
      fill: var(--resting);
      stroke: var(--list);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .bird {
      transition: none;
    }

    .coming,
    .coming :global(*) {
      animation: none;
    }
  }
</style>
