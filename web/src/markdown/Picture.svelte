<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { getAround } from './around';
  import Opened from './Opened.svelte';
  import type { Picture } from './tree';
  import { isLoose } from './words';

  let { picture }: { picture: Picture } = $props();

  const around = getAround();

  // Kept in here, so that a click counts for this picture and for no other in its place.
  let stage = $state<'closed' | 'loading' | 'open' | 'lost'>('closed');
  let width = $state(0);
  let height = $state(0);

  const WORDS = { closed: 'Show picture', loading: 'Loading', open: 'Hide', lost: 'Try again' };
  const description = $props.id();

  function press() {
    if (stage === 'open') stage = 'closed';
    else stage = 'loading';
  }
</script>

<!-- Another site learns who reads if its picture is loaded. So nothing is asked of it before the
     click, and then once: the same element waits out of sight and is shown when it is whole. -->
<figure class={{ across: width > 3 * height }} style:--wide={width} style:--high={height}>
  {#if stage === 'loading' || stage === 'open'}
    <a
      hidden={stage === 'loading'}
      href={picture.address}
      target="_blank"
      rel="noopener noreferrer"
    >
      <img
        referrerpolicy="no-referrer"
        src={picture.address}
        alt={picture.description}
        bind:naturalWidth={width}
        bind:naturalHeight={height}
        onload={() => (stage = 'open')}
        onerror={() => (stage = 'lost')}
      />
    </a>
  {/if}
  <figcaption>
    <p id={description} class={{ loose: isLoose(picture.description + picture.title) }}>
      <bdi>
        {picture.description}{picture.title && ` "${picture.title}"`}
      </bdi>{#if around.isOpened && picture.hidden}
        <Opened text={picture.hidden} isExact />
      {/if}
    </p>
    <!-- The button stands beside the site, so that everybody sees whom the click tells. -->
    <p class="small">
      <a href={picture.address} title={picture.address} target="_blank" rel="noopener noreferrer">
        {around.isOpened ? picture.address : picture.site}
      </a>
      <span role="status">{stage === 'lost' ? 'This picture did not load.' : ''}</span>
      <button
        type="button"
        aria-describedby={description}
        aria-disabled={stage === 'loading'}
        onclick={press}
      >
        {WORDS[stage]}
      </button>
    </p>
  </figcaption>
</figure>

<style>
  figure {
    display: flow-root;
    container-type: inline-size;
  }

  figure + :global(figure) {
    margin-top: 18px;
  }

  /* The sentence stands beside it, and a long one runs on below. */
  img {
    --print: min(
      var(--wide) * 1px,
      var(--picture-width, 320px),
      var(--picture-height, 220px) * var(--wide) / var(--high)
    );

    float: left;
    max-width: min(var(--picture-width, 320px), 100%);
    max-height: var(--picture-height, 220px);
    margin: 4px 20px 10px 0;
    /* As beside a picture that came with the post: less than 200 is no room for a sentence. */
    margin-right: clamp(20px, (220px + var(--print) - 100cqw) * 999, 100cqw - var(--print));
    /* Nobody can look whether it has see-through places. */
    background: #fff;
    border-radius: 8px;
    box-shadow: 0 0 0 1px var(--edge-strong);
  }

  a:focus-visible > img {
    outline: 2px solid var(--ring);
    outline-offset: 2px;
  }

  .across img {
    float: none;
    display: block;
    max-width: 100%;
    margin: 4px 0 10px;
  }

  .small {
    display: flex;
    flex-wrap: wrap;
    /* Below a long site: the room for a finger does not reach into its last line. */
    gap: 9px 12px;
    margin-top: 4px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  /* Quieter than a link in the text. */
  figure .small a {
    /* Else the end of a long site is cut off, and that says whose it is. */
    min-width: 0;
    color: inherit;
    text-decoration: none;
  }

  [role='status'] {
    color: var(--text-2);

    /* Else it has a gap of its own. */
    &:empty {
      position: absolute;
    }
  }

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
  }

  figure .small a:hover,
  button:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  :global([data-width='phone']) img {
    float: none;
    display: block;
    max-width: 100%;
    max-height: 420px;
    margin: 0 0 12px;
  }
</style>
