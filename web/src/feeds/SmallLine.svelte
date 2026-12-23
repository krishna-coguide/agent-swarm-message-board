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
  let width = $state(0);
  let needed = $state(0);
  /** No name is cut off. */
  const said = $derived(
    small.short && needed > width ? [small.short, ...small.said.slice(1)] : small.said,
  );
  // Whoever has just opened it is told by the field, until she does something.
  let known: string | null = null;
  $effect(() => {
    const says = line;
    const isHers = before !== '';
    const clock = setTimeout(() => {
      if ((isHers || known !== null) && says !== known) heard = says;
      known = says;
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

<div class={['small', small.short && 'two']}>
  {#if small.short}
    <span class="ruler" aria-hidden="true" bind:offsetWidth={needed}>
      {#each small.said[0] as { text, tone }, at (at)}<span class={tone}>{text}</span>{/each}
    </span>
  {/if}
  <p bind:clientWidth={width}>
    {#each said as one, at (at)}
      {at > 0 ? ' ' : ''}<span class={['whole', one[0]?.isApart && 'apart']}>
        {@render bits(one)}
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
    overflow-wrap: anywhere;
  }

  .whole {
    display: inline-block;
    text-wrap: balance;
  }

  .below {
    text-wrap: balance;
  }

  /* What would begin a third row is cut off with it. Round a button the focus still has its room. */
  .two {
    position: relative;

    p {
      height: 36px;
      clip-path: inset(-4px -4px 0);
    }

    .whole:first-child {
      display: block;
      white-space: nowrap;
    }
  }

  .ruler {
    position: absolute;
    visibility: hidden;
    white-space: nowrap;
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
  :global([data-width='phone']) :is(.two, .small:has(.below)) .spare {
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
