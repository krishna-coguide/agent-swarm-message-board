<script lang="ts">
  import {
    birdOf,
    HEAD_LARGE,
    HELMET_LARGE,
    INK,
    onPage,
    PATCH_LARGE,
    RING,
    turnOf,
    WHITE,
  } from './bird';

  type Pose = {
    /** Pixels for one unit of the grid. */
    unit: number;
    /** Where the eye stands. */
    x: number;
    y: number;
    facing?: 'right' | 'left';
    /** How far the pupil has moved, in units. */
    look?: [number, number];
    /** How far the beak is open, in degrees. */
    open?: number;
    /** 1 is an open eye, 0 a shut one. */
    lid?: number;
    asleep?: boolean;
    /** Whether a crest that lies flat stands up: where something happens. */
    raised?: boolean;
    /** Units of head to be seen behind the eye. With too few an ear or a nape stays away, or a
     * scrap of it would stand at the edge. */
    room?: number;
  };

  let {
    name,
    unit,
    x,
    y,
    facing = 'right',
    look = [0, 0],
    open = 0,
    lid = 1,
    asleep = false,
    raised = false,
    room = Infinity,
  }: { name: string } & Pose = $props();

  const id = $props.id();
  const { colours, beak, crest, patch, eye } = $derived(birdOf(name));
  const crestShape = $derived(crest.name === 'helmet' ? HELMET_LARGE : crest.shape);
  const patchShape = $derived(PATCH_LARGE[patch.name] ?? patch.shape);
  const patchRoom = $derived(patch.name === 'ear' ? 16 : patch.name === 'nape' ? 12 : 0);
  const head = $derived(onPage(colours.head));
  const beakColour = $derived(onPage(colours.beak));
  // A mark inside the head keeps its colour: it does not touch the ground.
  const mark = $derived(
    ['cap', 'bib', 'nape', 'front', 'hood'].includes(patch.name)
      ? onPage(colours.patch)
      : colours.patch,
  );
  const tip = $derived(beak.opens.slice(beak.opens.lastIndexOf(' ')));
  const reach = $derived(eye === 'white' ? 1 : 0.4);
</script>

<!-- A part of the picture around it. That svg is hidden from screen readers where the name is
     written beside it. -->
<g
  transform="translate({x} {y}) scale({facing === 'right'
    ? unit
    : -unit} {unit}) translate(-21.5 -19.5)"
>
  <!-- Head and mark are cut out together. One by one, the head shines through at the edge of a pale
       breast. -->
  <mask id="{id}-head" maskUnits="userSpaceOnUse" x="-12" y="-12" width="64" height="104">
    <path d={HEAD_LARGE} fill="#fff" />
  </mask>
  <clipPath id="{id}-lower"><path d="{beak.opens} L60 {tip} V70 H14Z" /></clipPath>
  <clipPath id="{id}-upper"><path d="{beak.opens} L60 {tip} V-30 H14Z" /></clipPath>
  <path
    transform={turnOf(crest.name, raised)}
    d={crestShape}
    style:fill={patch.name === 'cap' ? mark : head}
  />
  <g transform="rotate({open * 0.75} 24 21)">
    <g clip-path="url(#{id}-lower)">
      <path d={beak.shape} style:fill={beakColour} />
      <path d={beak.shape} fill="#7a2a00" opacity="0.28" />
    </g>
  </g>
  <g transform="rotate({open * -0.25} 24 21)">
    <path clip-path="url(#{id}-upper)" d={beak.shape} style:fill={beakColour} />
  </g>
  <g mask="url(#{id}-head)">
    <path d="M-12 -12H52V92H-12Z" style:fill={head} />
    {#if room >= patchRoom}
      <g style:fill={mark}>
        {#if patch.name === 'ring'}<circle {...RING} />{:else}<path d={patchShape} />{/if}
      </g>
    {/if}
  </g>
  {#if patch.name === 'cap'}
    <path transform={turnOf(crest.name, raised)} d={crestShape} style:fill={mark} />
  {/if}
  {#if !asleep}
    <g transform="translate(0 {19.5 * (1 - lid)}) scale(1 {lid})">
      {#if eye === 'white'}
        <circle cx="21.5" cy="19.5" r="2.9" fill={WHITE} />
      {/if}
      <circle
        cx={(eye === 'white' ? 21.9 : 21.5) + look[0] * reach}
        cy={19.5 + look[1] * reach}
        r={eye === 'white' ? 1.75 : 2.3}
        fill={INK}
      />
    </g>
  {:else if eye === 'white'}
    <path d="M18.628 19.9A2.9 2.9 0 0 0 24.372 19.9Q21.5 23.46 18.628 19.9Z" fill={WHITE} />
  {:else}
    <path
      d="M19 19.3C20.2 21.3 22.8 21.3 24 19.3"
      fill="none"
      stroke={INK}
      stroke-width="0.85"
      stroke-linecap="round"
    />
  {/if}
</g>
