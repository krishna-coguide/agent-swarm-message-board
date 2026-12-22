<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import { addressOf } from '../router';
  import type { Face } from './places';

  let { swarm, faces }: { swarm: string; faces: Face[] } = $props();

  let group = $state<HTMLElement>();
  /** All of them are one stop for the keyboard, and the arrows go from face to face. */
  let current = $state(0);

  function step(event: KeyboardEvent): void {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!by || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    group?.querySelectorAll('a')[current + by]?.focus();
  }
</script>

<!-- Everybody looks at him. -->
<div role="group" aria-label="Members around this name" bind:this={group}>
  {#each faces as { name, x, y, size, light }, at (name)}
    <a
      href={addressOf(swarm, { source: { type: 'author', name }, words: '', item: null })}
      title={name}
      aria-label={name}
      tabindex={at === current ? 0 : -1}
      style:left="{x - size / 2}px"
      style:top="{y - size / 2}px"
      style:border-radius="{size / 4}px"
      style:--light={light}
      onfocus={() => (current = at)}
      onkeydown={step}
    >
      <span class={{ turned: x > 0 }}><Bird {name} {size} /></span>
    </a>
  {/each}
</div>

<style>
  /* The middle of his tile. */
  div {
    position: absolute;
    top: 50%;
    left: 50%;
  }

  a {
    position: absolute;
    opacity: var(--light);

    &:is(:hover, :focus-visible) {
      opacity: 1;
    }
  }

  span {
    display: block;
  }

  .turned {
    transform: scaleX(-1);
  }
</style>
