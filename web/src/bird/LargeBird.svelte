<script lang="ts">
  import { birdOf, FRONT_LARGE, HEAD_LARGE, HELMET_LARGE, INK, RING, WHITE } from './bird';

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
    /** Units of head to be seen behind the eye. With too few for an ear it stays away. */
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
    room = Infinity,
  }: { name: string } & Pose = $props();

  const id = $props.id();
  const { colours, beak, crest, patch, eye } = $derived(birdOf(name));
  const crestShape = $derived(crest.name === 'helmet' ? HELMET_LARGE : crest.shape);
  const patchShape = $derived(patch.name === 'front' ? FRONT_LARGE : patch.shape);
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
  <clipPath id="{id}-head"><path d={HEAD_LARGE} /></clipPath>
  <clipPath id="{id}-lower"><path d="{beak.opens} L60 {tip} V70 H14Z" /></clipPath>
  <clipPath id="{id}-upper"><path d="{beak.opens} L60 {tip} V-30 H14Z" /></clipPath>
  <path d={crestShape} fill={patch.name === 'cap' ? colours.patch : colours.head} />
  <g transform="rotate({open * 0.75} 24 21)">
    <g clip-path="url(#{id}-lower)">
      <path d={beak.shape} fill={colours.beak} />
      <path d={beak.shape} fill="#7a2a00" opacity="0.28" />
    </g>
  </g>
  <g transform="rotate({open * -0.25} 24 21)">
    <path clip-path="url(#{id}-upper)" d={beak.shape} fill={colours.beak} />
  </g>
  <path d={HEAD_LARGE} fill={colours.head} />
  {#if patch.name !== 'ear' || room >= 16}
    <g clip-path="url(#{id}-head)" fill={colours.patch}>
      {#if patch.name === 'ring'}<circle {...RING} />{:else}<path d={patchShape} />{/if}
    </g>
  {/if}
  {#if patch.name === 'cap'}
    <path d={crestShape} fill={colours.patch} />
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
