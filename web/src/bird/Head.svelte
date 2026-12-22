<script lang="ts">
  import { birdOf, HEAD, INK, RING, turnOf, WHITE } from './bird';

  let { name }: { name: string } = $props();

  const id = $props.id();
  const { colours, beak, crest, patch, stance, eye } = $derived(birdOf(name));
</script>

<!-- The small bird without its tile, on the grid of 40. -->
<g transform="translate({stance.x} {stance.y}) scale({stance.scale})">
  <!-- Head and mark are cut out together, or the head shines through at the edge of a pale mark. -->
  <mask id="{id}-head" maskUnits="userSpaceOnUse" x="-12" y="-12" width="64" height="104">
    <path d={HEAD} fill="#fff" />
  </mask>
  <clipPath id="{id}-beak"><path d={beak.shape} /></clipPath>
  <path
    transform={turnOf(crest.name)}
    d={crest.shape}
    fill={patch.name === 'cap' ? colours.patch : colours.head}
  />
  <path d={beak.shape} fill={colours.beak} />
  <path clip-path="url(#{id}-beak)" d="M24 21L44 20.8V42H24Z" opacity="0.2" />
  <g mask="url(#{id}-head)">
    <path d="M-12 -12H52V92H-12Z" fill={colours.head} />
    <g fill={colours.patch}>
      {#if patch.name === 'ring'}<circle {...RING} />{:else}<path d={patch.shape} />{/if}
    </g>
  </g>
  {#if patch.name === 'cap'}
    <path transform={turnOf(crest.name)} d={crest.shape} fill={colours.patch} />
  {/if}
  {#if eye === 'white'}
    <circle cx="21.5" cy="19.5" r="2.9" fill={WHITE} />
    <circle cx="21.9" cy="19.5" r="1.75" fill={INK} />
  {:else}
    <circle cx="21.5" cy="19.5" r="2.3" fill={INK} />
  {/if}
</g>
