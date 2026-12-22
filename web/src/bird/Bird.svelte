<script lang="ts">
  import { birdOf, HEAD, INK, RING, WHITE } from './bird';

  let { name, size, grey = false }: { name: string; size: number; grey?: boolean } = $props();

  const id = $props.id();
  const { colours, beak, crest, patch, stance, eye } = $derived(birdOf(name));
</script>

<!-- The name is always written beside it, and a screen reader should say it once. -->
<svg class={{ grey }} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
  <clipPath id="{id}-tile"><rect width="40" height="40" rx="10" /></clipPath>
  <clipPath id="{id}-head"><path d={HEAD} /></clipPath>
  <clipPath id="{id}-beak"><path d={beak.shape} /></clipPath>
  <g clip-path="url(#{id}-tile)">
    <rect width="40" height="40" fill={colours.ground} />
    <g transform="translate({stance.x} {stance.y}) scale({stance.scale})">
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
    <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" class="edge" />
  </g>
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }

  .grey {
    filter: grayscale(1) contrast(0.6);
    opacity: 0.65;
  }

  .edge {
    fill: none;
    stroke: #000;
    stroke-opacity: 0.1;
  }
</style>
