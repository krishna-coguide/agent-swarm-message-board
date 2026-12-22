<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { birdOf, HEAD, INK, RING, turnOf, WHITE } from './bird';

  type Props = {
    name: string;
    /** How far the beak is, in degrees. */
    open?: number;
    /** What becomes of each colour. */
    paint?: (colour: string) => string;
  };
  let { name, open = 0, paint = (colour) => colour }: Props = $props();

  const id = $props.id();
  const { colours, beak, crest, patch, stance, eye } = $derived(birdOf(name));
  const tip = $derived(beak.opens.slice(beak.opens.lastIndexOf(' ')));
</script>

<!-- The small bird without its tile, on the grid of 40. -->
<g transform="translate({stance.x} {stance.y}) scale({stance.scale})">
  <!-- Head and mark are cut out together, or the head shines through at the edge of a pale mark. That
       takes a layer, which Firefox makes only for a clip of two shapes and the others only for what is
       not quite opaque. Not a mask: when a bird moves, WebKit goes on with an old part of it. -->
  <clipPath id="{id}-head"><path d={HEAD} /><path d="M0 0h.01v.01z" /></clipPath>
  <clipPath id="{id}-beak"><path d={beak.shape} /></clipPath>
  <path
    transform={turnOf(crest.name)}
    d={crest.shape}
    fill={paint(patch.name === 'cap' ? colours.patch : colours.head)}
  />
  {#if open === 0}
    <path d={beak.shape} fill={paint(colours.beak)} />
    <path
      clip-path="url(#{id}-beak)"
      d="M24 21L44 20.8V42H24Z"
      fill={paint('#000000')}
      opacity="0.2"
    />
  {:else}
    <clipPath id="{id}-lower"><path d="{beak.opens} L60 {tip} V70 H14Z" /></clipPath>
    <clipPath id="{id}-upper"><path d="{beak.opens} L60 {tip} V-30 H14Z" /></clipPath>
    <g transform="rotate({open * 0.75} 24 21)">
      <g clip-path="url(#{id}-lower)">
        <path d={beak.shape} fill={paint(colours.beak)} />
        <path d={beak.shape} fill={paint('#000000')} opacity="0.2" />
      </g>
    </g>
    <g transform="rotate({open * -0.25} 24 21)">
      <path clip-path="url(#{id}-upper)" d={beak.shape} fill={paint(colours.beak)} />
    </g>
  {/if}
  <g clip-path="url(#{id}-head)">
    <g opacity="0.999">
      <path d="M-12 -12H52V92H-12Z" fill={paint(colours.head)} />
      <g fill={paint(colours.patch)}>
        {#if patch.name === 'ring'}<circle {...RING} />{:else}<path d={patch.shape} />{/if}
      </g>
    </g>
  </g>
  {#if eye === 'white'}
    <circle cx="21.5" cy="19.5" r="2.9" fill={paint(WHITE)} />
    <circle cx="21.9" cy="19.5" r="1.75" fill={paint(INK)} />
  {:else}
    <circle cx="21.5" cy="19.5" r="2.3" fill={paint(INK)} />
  {/if}
</g>
