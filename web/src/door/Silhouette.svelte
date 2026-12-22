<script lang="ts">
  import { birdOf, HEAD, turnOf } from '../bird/bird';

  let { name }: { name: string } = $props();

  const { beak, crest, stance } = $derived(birdOf(name));
</script>

<!-- In the colour of what stands around it. -->
<g transform="translate({stance.x} {stance.y}) scale({stance.scale})">
  <path transform={turnOf(crest.name)} d={crest.shape} />
  <path d={beak.shape} />
  <path d={HEAD} />
</g>
