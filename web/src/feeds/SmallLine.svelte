<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Follows } from '../wire';
  import { type Bit, type Small, spokenLine } from './smallLine';

  type Props = {
    small: Small;
    /** Only for a screen reader, ahead of the line. */
    before: string;
    /** She presses a word that is no longer in the sentence. */
    onback: (part: Follows, isByKey: boolean) => void;
  };
  let { small, before, onback }: Props = $props();

  /** Read aloud once she stops, not with every letter. */
  const REST_MS = 700;

  const line = $derived(`${before} ${spokenLine(small)}`.trim());
  let heard = $state('');
  // Whoever has just opened it is told by the field, until she does something.
  let known: string | null = null;
  $effect(() => {
    const said = line;
    const isHers = before !== '';
    const clock = setTimeout(() => {
      if ((isHers || known !== null) && said !== known) heard = said;
      known = said;
    }, REST_MS);
    return () => clearTimeout(clock);
  });
</script>

{#snippet bits(all: Bit[])}
  {#each all as { text, tone, back, isSpare }, at (at)}
    {#if back}<button
        type="button"
        class={tone}
        onclick={({ detail }) => onback(back, detail === 0)}
      >
        {text}
      </button>{:else}<span class={[tone, isSpare && 'spare']}>{text}</span>{/if}
  {/each}
{/snippet}

<div class="small">
  <p>
    {#each small.said as said, at (at)}
      {at > 0 ? ' ' : ''}<span class={['whole', said[0]?.isApart && 'apart']}>
        {@render bits(said)}
      </span>
    {/each}
  </p>
  {#if small.below}<p class="below">{@render bits(small.below)}</p>{/if}
</div>
<p class="spoken" role="status">{heard}</p>

<style>
  /* Always as high as two rows, so that nothing below it moves. */
  .small {
    min-height: 36px;
    font-size: 13px;
    line-height: 18px;
  }

  .whole {
    display: inline-block;
    text-wrap: balance;
  }

  .below {
    text-wrap: balance;
  }

  .strong {
    color: var(--text-1);
    font-weight: 500;
  }

  .plain {
    color: var(--text-2);
    font-weight: 500;
  }

  .quiet {
    color: var(--text-3);
  }

  button:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) .small {
    min-height: 54px;
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) .spare,
  :global([data-width='phone']) .small:has(.below) .spare {
    display: none;
  }

  :global([data-width='phone']) .apart {
    display: block;
  }

  @media (max-width: 374px) {
    .small {
      min-height: 54px;
    }
  }
</style>
