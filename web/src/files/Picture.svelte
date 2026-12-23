<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { type Snippet, tick } from 'svelte';
  import type { Motion } from './motion.svelte';
  import Play from './Play.svelte';
  import { unturned } from '../markdown/hidden';
  import { isLoose } from '../markdown/words';
  import type { File } from '../wire';
  import { onGround } from './ground';
  import { getOwner, isVeryTall } from './shown';
  import Still from './Still.svelte';
  import Taking from './Taking.svelte';

  type Props = {
    file: File;
    address: string;
    sentence: string;
    /** In pixels of the picture. */
    width: number;
    height: number;
    /** From the third on. Without a sentence it is one of several in a line. */
    isSmall: boolean;
    /** It is asked for only when somebody presses. */
    waits?: boolean;
    /** Null if it does not move. */
    motion: Motion | null;
    /** Where she pressed a very wide one, from 0 to 1. */
    onlarge: (at?: number) => void;
    /** What else stands at the end of its small line. */
    extras?: Snippet | undefined;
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
    extras,
  }: Props = $props();

  const SMALL_PX = 76;
  const LONG_PX = 200;

  let isAsked = $state(false);
  const isHeld = $derived(waits && !isAsked);
  let didFail = $state(false);
  const isLost = $derived(motion ? motion.isLost : didFail);
  /** One in a draft lies still, whatever it is. */
  const moves = $derived(motion !== null && !motion.source);
  const begins = $derived(isVeryTall({ width, height }));
  /** Nothing stands beside it. */
  const isAlone = $derived(isSmall && !sentence);
  const alt = $derived.by(() => {
    if (!isAlone) return '';
    return `${file.name}${moves ? ', moving picture' : ''}`;
  });
  /** In a line of several: even at their height it would take the place of three. */
  const isLong = $derived(isSmall && (width * Math.min(SMALL_PX, height)) / height > LONG_PX);
  const id = $props.id();
  const owner = getOwner();

  let print = $state<HTMLButtonElement>();

  // The button goes, and the focus with it to the picture. Not from her words, if she is writing.
  async function ask() {
    isAsked = true;
    didFail = false;
    void motion?.load();
    await tick();
    if (document.activeElement === document.body) print?.focus();
  }

  /** She may be writing, and goes on there once the large one is closed. The keyboard comes back here. */
  const stay = (event: Event) => event.preventDefault();

  function pressPrint({ clientX, detail }: MouseEvent) {
    const { left = 0, width: across = 1 } = print?.getBoundingClientRect() ?? {};
    // By the keyboard it is nowhere, and a small one shows only its beginning.
    onlarge(detail && !isSmall ? (clientX - left) / across : 0);
  }

  function lose() {
    didFail = true;
    owner?.readAgain();
  }
</script>

<figure
  data-file
  class={{ across: width > 3 * height, tall: begins, few: isSmall, long: isLong, said: sentence }}
  style:--wide={width}
  style:--high={height}
>
  {#if !isLost && !isHeld}
    <!-- Its place is kept, so that nothing jumps when it comes. -->
    <button
      type="button"
      class={{ print: true, begins }}
      bind:this={print}
      aria-label={isAlone ? null : `Show large${isSmall && moves ? ', moving picture' : ''}`}
      aria-describedby={isAlone ? null : id}
      onmousedown={stay}
      onclick={pressPrint}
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
      {#if isSmall && moves}
        <span class="moves" aria-hidden="true">
          <svg width="10" height="10" viewBox="0 0 10 10"><path d="M1.5 .8v8.4L9 5Z" /></svg>
        </span>
      {/if}
    </button>
  {/if}
  {#if !isAlone || isLost}
    <figcaption>
      <p {id} class={{ unsaid: !sentence, loose: isLoose(sentence) }}>
        <bdi>{sentence || unturned(file.name)}</bdi>
      </p>
      {#if !isSmall || isLost}
        <Taking {file} isOffered={!motion?.running} hasSentence={sentence !== ''}>
          {#if isLost}
            <span role="status">This picture did not load.</span>
            <button type="button" aria-describedby={id} onclick={ask}> Try again </button>
          {:else if isHeld}
            <button type="button" aria-describedby={id} onclick={ask}>Show picture</button>
          {:else}
            {#if motion}<Play {motion} describedby={id} />{/if}
            {#if !motion?.running}
              <button
                type="button"
                class="quiet"
                aria-describedby={id}
                onmousedown={stay}
                onclick={() => onlarge()}
              >
                Show large
              </button>
            {/if}
          {/if}
          {@render extras?.()}
        </Taking>
      {/if}
    </figcaption>
  {/if}
</figure>

<style>
  figure {
    display: flow-root;
    min-width: 0;

    &:not(.few),
    &.said {
      container-type: inline-size;
    }
  }

  /* The sentence stands beside it, and a long one runs on below. Never larger than it is. */
  .print:not(.begins) {
    --print: min(
      var(--wide) * 1px,
      var(--picture-width, 320px),
      var(--picture-height, 220px) * var(--wide) / var(--high)
    );
  }

  .print {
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

  .print > :global(:is(img, canvas)) {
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
    --height: min(var(--high) * 1px, 76px);
    --print: calc(var(--height) * var(--wide) / var(--high));

    float: none;
    display: block;
    width: var(--print);
    height: var(--height);
    margin: 0;
    border-radius: 6px;

    /* A finger hits a narrow one too, and never the one beside it. */
    &::after {
      position: absolute;
      inset: 0 min(0px, var(--print) - 44px) 0 0;
      content: '';
    }
  }

  .few {
    min-width: 44px;
  }

  .few.said .print {
    /* As at the large ones, but with less than 100 the sentence begins below. */
    --below: calc((116px + var(--print) - 100cqw) * 999);

    float: left;
    margin: 4px clamp(16px, var(--below), 100cqw - var(--print)) clamp(4px, var(--below), 10px) 0;
  }

  .few.tall .print {
    --print: min(var(--wide) * 1px, 56px);
  }

  .few.long .print {
    --print: 160px;
    --soft: 44px;

    aspect-ratio: auto;
  }

  /* The fine line lies inside and fades with it, as at a very tall one. */
  .tall .print,
  .long .print {
    box-shadow: none;
  }

  .long .print > :global(:is(img, canvas)) {
    border: 1px solid var(--edge-strong);
    object-fit: cover;
    object-position: left top;
    mask-image: linear-gradient(to right, #000 calc(100% - var(--soft)), transparent);
  }

  /* On a ground of its own, the same by night and by day. */
  .moves {
    position: absolute;
    bottom: 6px;
    left: 6px;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #0b0b0cd9;
    fill: #f3f3f4;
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

    figure.tall:not(.few) .print {
      --place: var(--picture-height, 275px);

      width: var(--print);
    }
  }
</style>
