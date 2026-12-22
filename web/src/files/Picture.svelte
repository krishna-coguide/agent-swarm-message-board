<script lang="ts">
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
  };
  let { name, address, sentence, width, height, isSmall }: Props = $props();

  let isLost = $state(false);
  const id = $props.id();
  const owner = getOwner();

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
    <img
      src={address}
      {width}
      {height}
      loading="lazy"
      alt={isSmall ? sentence || name : ''}
      onerror={lose}
    />
  {/if}
  {#if !isSmall || isLost}
    <figcaption>
      <p {id} class={{ unsaid: !sentence }}>{sentence || name}</p>
      {#if isLost}
        <p class="small">
          <span role="status">This picture did not load.</span>
          <button type="button" aria-describedby={id} onclick={() => (isLost = false)}>
            Try again
          </button>
        </p>
      {/if}
    </figcaption>
  {/if}
</figure>

<style>
  figure {
    display: flow-root;
    min-width: 0;
  }

  /* The sentence stands beside it, and a long one runs on below. Never larger than it is. */
  img {
    float: left;
    width: min(
      var(--wide) * 1px,
      var(--picture-width, 320px),
      var(--picture-height, 220px) * var(--wide) / var(--high)
    );
    max-width: 100%;
    height: auto;
    aspect-ratio: var(--wide) / var(--high);
    margin: 4px 20px 10px 0;
    border-radius: 8px;
    box-shadow: 0 0 0 1px var(--edge-strong);
  }

  .across img {
    float: none;
    display: block;
    width: calc(var(--wide) * 1px);
    margin: 0 0 10px;
  }

  .few img {
    float: none;
    display: block;
    width: auto;
    max-width: 100%;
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
  }

  button {
    position: relative;
    margin-left: 12px;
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

  :global([data-width='phone']) figure:not(.few) img {
    float: none;
    display: block;
    width: min(var(--wide) * 1px, 420px * var(--wide) / var(--high));
    margin: 0 0 12px;
  }
</style>
