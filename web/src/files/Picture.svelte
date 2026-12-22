<script lang="ts">
  import { tick } from 'svelte';
  import type { Motion } from './motion.svelte';
  import Play from './Play.svelte';
  import { getOwner } from './shown';
  import Still from './Still.svelte';

  type Props = {
    name: string;
    address: string;
    sentence: string;
    /** In pixels of the picture. */
    width: number;
    height: number;
    /** One of several in a line, without its sentence. */
    isSmall: boolean;
    /** It is asked for only when somebody presses. */
    waits?: boolean;
    /** Null if it does not move. */
    motion: Motion | null;
    onlarge: () => void;
  };
  let {
    name,
    address,
    sentence,
    width,
    height,
    isSmall,
    waits = false,
    motion,
    onlarge,
  }: Props = $props();

  let isAsked = $state(false);
  const isHeld = $derived(waits && !isAsked);
  let didFail = $state(false);
  const isLost = $derived(motion ? motion.isLost : didFail);
  const alt = $derived(isSmall ? sentence || name : '');
  const id = $props.id();
  const owner = getOwner();

  let print = $state<HTMLButtonElement>();

  // The button goes, and the focus with it to the picture.
  async function ask() {
    isAsked = true;
    didFail = false;
    void motion?.load();
    await tick();
    print?.focus();
  }

  function lose() {
    didFail = true;
    owner?.readAgain();
  }
</script>

<figure
  class={{ across: width > 3 * height, few: isSmall }}
  style:--wide={width}
  style:--high={height}
>
  {#if !isLost && !isHeld}
    <!-- Its place is kept, so that nothing jumps when it comes. -->
    <button
      type="button"
      class="print"
      bind:this={print}
      aria-label={isSmall ? null : 'Show large'}
      aria-describedby={isSmall ? null : id}
      onclick={onlarge}
    >
      {#if motion}
        <Still {motion} {width} {height} {alt} fills />
      {:else}
        <img src={address} {width} {height} loading="lazy" {alt} onerror={lose} />
      {/if}
    </button>
  {/if}
  {#if !isSmall || isLost}
    <figcaption>
      <p {id} class={{ unsaid: !sentence }}>{sentence || name}</p>
      <p class="small">
        {#if isLost}
          <span role="status">This picture did not load.</span>
          <button type="button" aria-describedby={id} onclick={ask}> Try again </button>
        {:else if isHeld}
          <button type="button" aria-describedby={id} onclick={ask}>Show picture</button>
        {:else}
          {#if motion}<Play {motion} describedby={id} />{/if}
          {#if !motion?.running}
            <button type="button" class="quiet" aria-describedby={id} onclick={onlarge}>
              Show large
            </button>
          {/if}
        {/if}
      </p>
    </figcaption>
  {/if}
</figure>

<style>
  figure {
    display: flow-root;
    min-width: 0;
  }

  /* The sentence stands beside it, and a long one runs on below. Never larger than it is. */
  .print {
    float: left;
    width: min(
      var(--wide) * 1px,
      var(--picture-width, 320px),
      var(--picture-height, 220px) * var(--wide) / var(--high)
    );
    max-width: 100%;
    aspect-ratio: var(--wide) / var(--high);
    margin: 4px 20px 10px 0;
    border-radius: 8px;
    box-shadow: 0 0 0 1px var(--edge-strong);
    cursor: zoom-in;
  }

  img,
  .print > :global(canvas) {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: inherit;
  }

  .across .print {
    float: none;
    display: block;
    width: calc(var(--wide) * 1px);
    margin: 0 0 10px;
  }

  .few .print {
    float: none;
    display: block;
    width: auto;
    height: 76px;
    margin: 0;
    border-radius: 6px;
  }

  .unsaid {
    color: var(--text-3);
  }

  .small {
    margin-top: 4px;
    color: var(--text-2);
    font-size: 13px;
    line-height: 18px;

    :global(button) {
      position: relative;
      color: var(--text-1);
      font-weight: 500;

      /* Room for a finger. */
      &::after {
        position: absolute;
        inset: -9px -8px;
        content: '';
      }

      &:hover {
        text-decoration: underline;
        text-underline-offset: 3px;
      }
    }

    :global(span) + button {
      margin-left: 12px;
    }

    .quiet:not(:hover) {
      color: inherit;
    }
  }

  :global([data-width='phone']) {
    figure:not(.few) .print {
      float: none;
      display: block;
      width: min(var(--wide) * 1px, 420px * var(--wide) / var(--high));
      margin: 0 0 12px;
    }

    .small {
      line-height: 26px;

      :global(button) {
        font-size: 14px;
      }
    }
  }
</style>
