<script lang="ts" module>
  import { birdOf } from './bird';

  /** Pixels for one unit of the bird's grid, on the grid of the wall. */
  const UNIT = 8;
  export const EDGE = 560;
  const TOP = 40;

  /** Where the bird stands on the wall. Its beak must not reach the words beside it, and where its
   * breast would miss the edge by a hair it moves up to it. */
  export function standOf(name: string): { left: number; isAtEdge: boolean } {
    const { beak, stance } = birdOf(name);
    const at = (x: number) => x * stance.scale + stance.x;
    const tip = UNIT * at(21.5 + beak.reach);
    const close = EDGE - UNIT * at(25.8);
    const isAtEdge = Math.abs(close - 337) < 14 && close + tip <= 674;
    return { left: isAtEdge ? close : Math.min(337, 658 - tip), isAtEdge };
  }
</script>

<script lang="ts">
  import { INK, onPage, RING, turnOf, WHITE, wingOf } from './bird';

  type Props = {
    name: string;
    /** Cut off at the edge of the wall, all but the beak. */
    isCut: boolean;
    /** Nothing at all stands beside it, and the breast is broader. */
    isAlone: boolean;
    /** The colour as it is on the ground of the page. */
    shade?: (colour: string) => string;
  };
  let { name, isCut, isAlone, shade = onPage }: Props = $props();

  // The neck goes on into a breast that runs down past the lower edge, and so do its marks.
  const BACK = 'M29 20.5 A11 11 0 1 0 8 24.5 C9.5 29 8 34 3 41 C-.5 46 -1 53 -1 62 V220';
  const FRONT = 'C33 54 27 48 27 41 C27 36.5 23.76 30.73 26.402 27.6 A11 11 0 0 0 29 20.5Z';
  const LONG: Partial<Record<string, string>> = {
    bib: 'M30 25 C22 25 17 30 16 42 V220 H60V25Z',
    nape: 'M-2 6 H14 C10.5 16 11 28 17 42 V220 H-9Z',
    hood: 'M-9 25.5 C8 23.5 20 26 34 25.5 V220 H-9Z',
  };
  const HELMET_FOOT = 'M6.5 17 C6.3 20 7 22.5 8 24.8 L14 20Z';

  const id = $props.id();
  const { colours, beak, crest, patch, stance, eye } = $derived(birdOf(name));
  const wing = $derived(wingOf(name));
  const { left, isAtEdge } = $derived(standOf(name));
  const breast = $derived(
    `${BACK} ${isAlone ? 'H64 V100 C64 84 54 72 40 60' : 'H60 V76 C53 70.5 47 66 40 60'} ${FRONT}`,
  );
  const chin = $derived(isAtEdge ? 300 : TOP + UNIT * (stance.y + 28 * stance.scale));
  const isCapped = $derived(patch.name === 'cap');
</script>

{#snippet feathers()}<path d={wing.shape} style:fill={shade(wing.colour)} />{/snippet}

<clipPath id="{id}-wall">
  <path d={isCut ? `M0 0H1180V${chin}H${EDGE}V1700H0Z` : 'M-300 0H1180V1700H-300Z'} />
</clipPath>
<!-- Head and marks are cut out together, or the head shines through at the edge of a pale mark. -->
<mask id="{id}-breast" maskUnits="userSpaceOnUse" x="-12" y="-12" width="92" height="232">
  <path d={breast} fill="#fff" />
</mask>
<clipPath id="{id}-beak"><path d={beak.shape} /></clipPath>
<clipPath id="{id}-cap"><path d="M-9 -9H44V17.5H-9Z" /></clipPath>
<g clip-path="url(#{id}-wall)">
  <g transform="translate({left} {TOP}) scale({UNIT})">
    <g transform="translate({stance.x} {stance.y}) scale({stance.scale})">
      <path
        transform={turnOf(crest.name)}
        d={crest.shape}
        style:fill={shade(isCapped ? colours.patch : colours.head)}
      />
      <path d={beak.shape} style:fill={shade(colours.beak)} />
      <path clip-path="url(#{id}-beak)" d="M24 21L44 20.8V42H24Z" opacity="0.2" />
      {#if crest.name === 'helmet'}<path d={HELMET_FOOT} style:fill={shade(colours.head)} />{/if}
      <g mask="url(#{id}-breast)">
        <path d="M-12 -12H80V220H-12Z" style:fill={shade(colours.head)} />
        {#if !wing.over}{@render feathers()}{/if}
        <g style:fill={shade(colours.patch)}>
          {#if patch.name === 'ring'}<circle {...RING} />{:else}
            <path d={LONG[patch.name] ?? patch.shape} />
          {/if}
        </g>
        {#if wing.over}{@render feathers()}{/if}
      </g>
      {#if isCapped}
        <!-- So large, its foot would show below the cap. -->
        <g clip-path="url(#{id}-cap)">
          <path transform={turnOf(crest.name)} d={crest.shape} style:fill={shade(colours.patch)} />
        </g>
      {/if}
      {#if eye === 'white'}
        <circle cx="21.5" cy="19.5" r="2.9" fill={WHITE} />
        <circle cx="21.9" cy="19.5" r="1.75" fill={INK} />
      {:else}
        <circle cx="21.5" cy="19.5" r="2.3" fill={INK} />
      {/if}
    </g>
  </g>
</g>
