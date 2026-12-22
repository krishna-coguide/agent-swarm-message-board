<script lang="ts">
  import { birdOf, greyed, muted } from './bird';
  import Head from './Head.svelte';

  type Props = {
    name: string;
    size: number;
    grey?: boolean;
    open?: number;
    /** Its colours are only as full as `--full` says. */
    isMuted?: boolean;
  };
  let { name, size, grey = false, open = 0, isMuted = false }: Props = $props();

  const id = $props.id();
  const paint = $derived(grey ? greyed : isMuted ? muted : undefined);
  const ground = $derived(birdOf(name).colours.ground);
</script>

<!-- The name is always written beside it, and a screen reader should say it once. By `data-name` a large
     bird finds its small face when it flies there. -->
<svg
  class={{ grey }}
  data-name={name}
  width={size}
  height={size}
  viewBox="0 0 40 40"
  aria-hidden="true"
>
  <clipPath id="{id}-tile"><rect width="40" height="40" rx="10" /></clipPath>
  <g clip-path="url(#{id}-tile)">
    <rect width="40" height="40" fill={paint?.(ground) ?? ground} />
    <Head {name} {open} {paint} />
    <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" class="edge" />
  </g>
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }

  .grey {
    opacity: 0.65;
  }

  .edge {
    fill: none;
    stroke: #000;
    stroke-opacity: 0.1;
  }

  /* Black, greyed. */
  .grey .edge {
    stroke: #333;
  }
</style>
