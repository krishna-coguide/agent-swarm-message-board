<script lang="ts">
  import { birdOf, HEAD, INK, RING, WHITE } from './bird';

  let { name }: { name: string } = $props();

  const id = $props.id();
  const { colours, beak, crest, patch, stance, eye } = $derived(birdOf(name));
</script>

<!-- The small bird without its tile, on the grid of 40. -->
<g transform="translate({stance.x} {stance.y}) scale({stance.scale})">
  <clipPath id="{id}-head"><path d={HEAD} /></clipPath>
  <clipPath id="{id}-beak"><path d={beak.shape} /></clipPath>
  <path d={crest.shape} fill={patch.name === 'cap' ? colours.patch : colours.head} />
  <path d={beak.shape} fill={colours.beak} />
  <path clip-path="url(#{id}-beak)" d="M24 21L44 20.8V42H24Z" opacity="0.2" />
  <path d={HEAD} fill={colours.head} />
  <g clip-path="url(#{id}-head)" fill={colours.patch}>
    {#if patch.name === 'ring'}<circle {...RING} />{:else}<path d={patch.shape} />{/if}
  </g>
  {#if patch.name === 'cap'}
    <path d={crest.shape} fill={colours.patch} />
  {/if}
  {#if eye === 'white'}
    <circle cx="21.5" cy="19.5" r="2.9" fill={WHITE} />
    <circle cx="21.9" cy="19.5" r="1.75" fill={INK} />
  {:else}
    <circle cx="21.5" cy="19.5" r="2.3" fill={INK} />
  {/if}
</g>
