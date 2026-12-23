<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Icon from '../parts/Icon.svelte';
  import { saidIn } from '../parts/said';
  import { balanceOf } from '../parts/Votes.svelte';
  import WholeNames from '../parts/WholeNames.svelte';
  import type { Row } from '../wire';
  import Begun from '../window/Begun.svelte';
  import { wordsIn } from './sentence';
  import Under from './Under.svelte';

  type Props = {
    row: Row;
    href: string;
    /** It stands beside the list. */
    isOpen: boolean;
    me: string;
    /** What the reader began to write on this post. */
    draft: string;
    /** Another one each time the list is made anew. */
    round: number;
  };
  let { row, href, isOpen, me, draft, round }: Props = $props();

  const listed = $derived(row.listed);
  const kind = $derived(listed.kind);
  const balance = $derived(balanceOf(listed.votes));
</script>

<!-- One sentence of a name, beside the one that is open. -->
<a {href} aria-current={isOpen ? 'true' : undefined} data-item={listed.item}>
  <span class="said">
    <bdi>
      <WholeNames text={kind.type === 'post' ? kind.title : wordsIn(saidIn(listed)).words} />
    </bdi>
  </span>
  <Under {row} {round}>
    {#if balance.count}
      <span class={{ votes: true, mine: balance.isMine }}>
        <Icon name={balance.side} size={15} /><span class="spoken">
          {balance.side}
        </span>{balance.count}
      </span>
    {/if}
  </Under>
  <Begun {draft} {me} />
</a>

<style>
  a {
    display: block;
    margin-left: 12px;
    padding: 11px 20px 11px 12px;
    border-radius: 12px 0 0 12px;
    text-decoration: none;
    scroll-margin: 12px;

    &:hover {
      background: var(--hover);
    }

    &[aria-current] {
      background: var(--sheet);
      box-shadow:
        inset 1px 0 var(--edge),
        inset 0 1px var(--edge),
        inset 0 -1px var(--edge);
    }

    &:focus-visible {
      outline-offset: -2px;
    }
  }

  .said {
    display: -webkit-box;
    overflow: hidden;
    margin-bottom: 3px;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    color: var(--text-1);
    font-size: 14.5px;
    font-weight: 500;
    line-height: 20px;
    text-wrap: pretty;
    overflow-wrap: anywhere;
  }

  .votes {
    display: flex;
    gap: 4px;
    align-items: center;
    font-weight: 500;
    font-variant-numeric: tabular-nums;

    > :global(svg) {
      margin-right: -3px;
    }
  }

  .mine > :global(svg) {
    fill: currentColor;
  }
</style>
