<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import { getAddressOf } from '../parts/common';
  import type { Face } from './places';

  let { swarm, faces }: { swarm: string; faces: Face[] } = $props();

  const addressOf = getAddressOf();
  let group = $state<HTMLElement>();
  /** All of them are one stop for the keyboard, and the arrows go from face to face. */
  let current = $state(0);

  function step(event: KeyboardEvent): void {
    // Up and down would lead out of the group, to the sentences.
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: 0, ArrowDown: 0 }[event.key];
    if (by === undefined || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    event.preventDefault();
    group?.querySelectorAll('a')[current + by]?.focus();
  }
</script>

<!-- Everybody looks at him. -->
<div role="group" aria-label="Members around this name" bind:this={group}>
  {#each faces as { name, x, y, size, far }, at (name)}
    <a
      class={{ far }}
      href={addressOf(swarm, { source: { type: 'author', name }, words: '', item: null })}
      title={name}
      aria-label={name}
      tabindex={at === current ? 0 : -1}
      style:left="{x - size / 2}px"
      style:top="{y - size / 2}px"
      style:border-radius="{size / 4}px"
      style:--light={far?.light}
      style:--day-shift={far && `${far.dayShift}px`}
      style:--day-scale={far?.dayScale}
      onfocus={() => (current = at)}
      onkeydown={step}
    >
      <span class={{ turned: x > 0 }}><Bird {name} {size} /></span>
    </a>
  {/each}
</div>

<style>
  a {
    position: absolute;
  }

  span {
    display: block;
  }

  .turned {
    transform: scaleX(-1);
  }

  .far {
    opacity: var(--light);

    &:is(:hover, :focus-visible) {
      opacity: 1;
    }
  }

  @media (prefers-color-scheme: light) {
    :global(:root:not([data-look='dark'])) .far {
      opacity: 1;
      scale: var(--day-scale);
      translate: var(--day-shift);
    }
  }

  :global(:root[data-look='light']) .far {
    opacity: 1;
    scale: var(--day-scale);
    translate: var(--day-shift);
  }
</style>
