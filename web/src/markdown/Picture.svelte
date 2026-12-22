<script lang="ts">
  import type { Picture } from './tree';

  let { picture }: { picture: Picture } = $props();

  // Kept in here, so that a click counts for this picture and for no other in its place.
  let stage = $state<'closed' | 'loading' | 'open' | 'lost'>('closed');

  const WORDS = { closed: 'Show picture', loading: 'Loading', open: 'Hide', lost: 'Try again' };
  const description = $props.id();
  const text = $derived(picture.description || 'A picture without a description');

  function press() {
    if (stage === 'open') stage = 'closed';
    else stage = 'loading';
  }
</script>

{#snippet site()}<span class="site">{picture.site}</span>{/snippet}

<!-- Another site learns who reads if its picture is loaded. So nothing is asked of it before the
     click, and then once: the same element waits out of sight and is shown when it is whole. -->
<span class="picture">
  <span class={['strip', { long: picture.isLong }]}>
    <span class="words" title={picture.address}>
      {#if picture.isLong}{@render site()}{/if}
      <span id={description} class={{ missing: !picture.description }}>
        {text}{#if picture.title}{` "${picture.title}"`}{/if}
      </span>
      <span class="foot">
        {#if stage === 'lost'}
          <a href={picture.address} target="_blank" rel="noopener noreferrer">{@render site()}</a>
        {:else}
          {@render site()}
        {/if}
        <span role="status">{stage === 'lost' ? 'This picture did not load.' : ''}</span>
      </span>
    </span>
    <button
      type="button"
      class={{ quiet: stage === 'open' }}
      aria-describedby={description}
      aria-disabled={stage === 'loading'}
      onclick={press}
    >
      {WORDS[stage]}
    </button>
  </span>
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
        alt={text}
        onload={() => (stage = 'open')}
        onerror={() => (stage = 'lost')}
      />
    </a>
  {/if}
</span>

<style>
  /* Spans, because it can stand in a paragraph, a heading or a cell. A box of its own for the
     site: no writing before it can turn it. */
  .picture,
  .words > *,
  a:not([hidden]),
  img {
    display: block;
  }

  .picture {
    margin: 16px 0 20px;
    padding: 6px;
    border-radius: 5px;
    background: light-dark(#f4f4f5, #2b2b2f);
    box-shadow: inset 0 0 0 1px light-dark(#0000001f, #ffffff24);
    color: var(--text-body);
    font-size: 15px;
    font-weight: 400;
    line-height: 22px;
  }

  .strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 20px;
    padding: 8px 8px 8px 12px;

    &.long {
      align-items: start;
    }
  }

  /* In a narrow cell the button stands below them. */
  .words {
    flex: 1 1 8rem;
    min-width: 0;
  }

  .missing {
    color: var(--text-2);
  }

  .site,
  [role='status'] {
    font-size: 13px;
    line-height: 18px;
  }

  .site {
    color: var(--text-2);
  }

  .words > .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 10px;
    margin-top: 2px;
  }

  [role='status'] {
    color: var(--text-1);
  }

  button {
    flex: none;
    width: 112px;
    height: 32px;
    border-radius: 8px;
    background: light-dark(#fff, transparent);
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-weight: 500;
    text-align: center;

    &.quiet {
      background: none;
      box-shadow: none;
      color: var(--text-2);
      text-align: end;
    }
  }

  .words a {
    width: fit-content;
  }

  /* Never larger than it is, than the text or than the window. */
  img {
    max-width: 100%;
    max-height: 80dvh;
    margin: 6px auto 0;
    border-radius: 2px;
    outline: 1px solid light-dark(#00000014, transparent);
  }
</style>
