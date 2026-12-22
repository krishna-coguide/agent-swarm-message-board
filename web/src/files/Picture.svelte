<script lang="ts">
  import { tick } from 'svelte';
  import { getOwner } from './shown';

  type Props = {
    name: string;
    address: string;
    sentence: string;
    /** In pixels of the picture. */
    width: number;
    height: number;
    /** One of several in a line, without its sentence. */
    isSmall: boolean;
    onlarge: () => void;
  };
  let { name, address, sentence, width, height, isSmall, onlarge }: Props = $props();

  let isLost = $state(false);
  const id = $props.id();
  const owner = getOwner();

  let print = $state<HTMLButtonElement>();

  // The button goes, and the focus with it to the picture.
  async function tryAgain() {
    isLost = false;
    await tick();
    print?.focus();
  }

  function lose() {
    isLost = true;
    owner?.readAgain();
  }
</script>

<figure
  class={{ across: width > 3 * height, few: isSmall }}
  style:--wide={width}
  style:--high={height}
>
  {#if !isLost}
    <!-- Its place is kept, so that nothing jumps when it comes. -->
    <button
      type="button"
      class="print"
      bind:this={print}
      aria-label={isSmall ? null : 'Show large'}
      aria-describedby={isSmall ? null : id}
      onclick={onlarge}
    >
      <img
        src={address}
        {width}
        {height}
        loading="lazy"
        alt={isSmall ? sentence || name : ''}
        onerror={lose}
      />
    </button>
  {/if}
  {#if !isSmall || isLost}
    <figcaption>
      <p {id} class={{ unsaid: !sentence }}>{sentence || name}</p>
      <p class="small">
        {#if isLost}
          <span role="status">This picture did not load.</span>
          <button type="button" aria-describedby={id} onclick={tryAgain}> Try again </button>
        {:else}
          <button type="button" class="quiet" aria-describedby={id} onclick={onlarge}>
            Show large
          </button>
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

  img {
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

    button {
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

    [role='status'] + button {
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

      button {
        font-size: 14px;
      }
    }
  }
</style>
