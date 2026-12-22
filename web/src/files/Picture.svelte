<script lang="ts">
  import { tick } from 'svelte';
  import type { Motion } from './motion.svelte';
  import Play from './Play.svelte';
  import type { File } from '../wire';
  import { onGround } from './ground';
  import { getOwner } from './shown';
  import Still from './Still.svelte';
  import Taking from './Taking.svelte';

  type Props = {
    file: File;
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
    file,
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
  const alt = $derived(isSmall ? sentence || file.name : '');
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
  data-file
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
        <img
          src={address}
          {width}
          {height}
          loading="lazy"
          {alt}
          onerror={lose}
          {@attach onGround(file.name)}
        />
      {/if}
    </button>
  {/if}
  {#if !isSmall || isLost}
    <figcaption>
      <p {id} class={{ unsaid: !sentence }}>{sentence || file.name}</p>
      <Taking {file} isOffered={!motion?.running} hasSentence={sentence !== ''}>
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
      </Taking>
    </figcaption>
  {/if}
</figure>

<style>
  figure {
    display: flow-root;
    min-width: 0;

    &:not(.few) {
      container-type: inline-size;
    }
  }

  /* The sentence stands beside it, and a long one runs on below. Never larger than it is. */
  .print {
    --print: min(
      var(--wide) * 1px,
      var(--picture-width, 320px),
      var(--picture-height, 220px) * var(--wide) / var(--high)
    );

    position: relative;
    float: left;
    width: var(--print);
    max-width: 100%;
    aspect-ratio: var(--wide) / var(--high);
    margin: 4px 20px 10px 0;
    /* With less than 200 beside it nothing stands there, and the sentence begins below. */
    margin-right: clamp(20px, (220px + var(--print) - 100cqw) * 999, 100cqw - var(--print));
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

    /* A finger hits a very tall one too, and never the one beside it. */
    &::after {
      position: absolute;
      inset: 0 min(0px, 76px * var(--wide) / var(--high) - 44px) 0 0;
      content: '';
    }
  }

  .few {
    min-width: 44px;
  }

  .unsaid {
    color: var(--text-3);
  }

  :global([data-width='phone']) {
    figure:not(.few) .print {
      float: none;
      display: block;
      width: min(var(--wide) * 1px, 420px * var(--wide) / var(--high));
      margin: 0 0 12px;
    }
  }
</style>
