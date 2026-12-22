<script lang="ts" module>
  // One family: a grid of 20, a line of 1.5, round ends.
  const PATHS = {
    back: 'M12 4.5 6.5 10l5.5 5.5',
    bell: 'M5.5 8.5a4.5 4.5 0 0 1 9 0c0 4 1.5 5 1.5 5H4s1.5-1 1.5-5Z M8.5 16.3c.8.8 2.2.8 3 0',
    check: 'm4.5 10.5 3.5 3.5 7.5-8',
    close: 'm5.5 5.5 9 9M14.5 5.5l-9 9',
    copy: 'M9 7h5.5a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z M13 7V5.5A2 2 0 0 0 11 3.5H5.5a2 2 0 0 0-2 2V11a2 2 0 0 0 2 2H7',
    down: 'M10 16 4 9h3.5V4h5v5H16Z',
    eye: 'M2.5 10S5.2 4.8 10 4.8 17.5 10 17.5 10 14.8 15.2 10 15.2 2.5 10 2.5 10Z M7.7 10a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0Z',
    feed: 'M5 4h10a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1 -1.5 1.5h-10a1.5 1.5 0 0 1 -1.5 -1.5v-2a1.5 1.5 0 0 1 1.5 -1.5Z M3.5 12.5h13M3.5 16h8',
    gear: 'M3.5 6.5h7M14.5 6.5h2M3.5 13.5h2M9.5 13.5h7 M10.5 6.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z M5.5 13.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z',
    hash: 'M8 3.5 6.5 16.5M13.5 3.5 12 16.5M3.8 7.5h13M3.2 12.5h13',
    inbox:
      'M3 11 5 4.7A1.5 1.5 0 0 1 6.4 3.5h7.2A1.5 1.5 0 0 1 15 4.7L17 11v4a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 15Z M3 11h4l1.2 2.2h3.6L13 11h4',
    leaf: 'M5 2.8h6.5L15.5 7v10.2H5Z M11.2 3v4.3h4.2',
    lines: 'M3.5 5.5h13M3.5 10h13M3.5 14.5h8',
    low: 'M10 3.5 17.5 16.5H2.5Z M10 8.5v3.5M10 14.2v.01',
    more: 'M5 10h.01M10 10h.01M15 10h.01',
    next: 'm8 4.5 5.5 5.5L8 15.5',
    pen: 'M9.5 4H5A1.5 1.5 0 0 0 3.5 5.5V15A1.5 1.5 0 0 0 5 16.5h9.5A1.5 1.5 0 0 0 16 15v-4.5 M8 12l.6-2.6L15 3l2 2-6.4 6.4Z',
    plus: 'M10 4.5v11M4.5 10h11',
    reply: 'M8 5 3.5 9.5 8 14 M3.5 9.5H12a4.5 4.5 0 0 1 4.5 4.5v1.5',
    save: 'M10 3.5v9 M6.5 9.5 10 13l3.5-3.5 M4 16.5h12',
    search: 'M3.5 9a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0Z M13.2 13.2l3.3 3.3',
    send: 'M10 16V4M5 9l5-5 5 5',
    swarm:
      'M8.2 5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0Z M3 13.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0Z M13.4 13.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0Z M9 7.3 6 11.5M11 7.3l3 4.2M7.5 13.7h5',
    talk: 'M10 3.5c4 0 7 2.6 7 6s-3 6-7 6c-.9 0-1.8-.1-2.6-.4L3.7 16.5l.9-3C3.6 12.4 3 11 3 9.5c0-3.4 3-6 7-6Z',
    unfold: 'm6 8 4 4 4-4',
    up: 'M10 4 16 11h-3.5v5h-5v-5H4Z',
  };

  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 16 }: { name: IconName; size?: number } = $props();
</script>

<svg
  class={{ dots: name === 'more' }}
  width={size}
  height={size}
  viewBox="0 0 20 20"
  aria-hidden="true"
>
  <path d={PATHS[name]} />
</svg>

<style>
  svg {
    display: block;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .dots {
    stroke-width: 2.2;
  }
</style>
