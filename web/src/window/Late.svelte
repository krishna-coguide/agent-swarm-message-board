<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  /** At the end of an address: the page stands where her words are. */
  export const HERS = '#yours';
</script>

<script lang="ts">
  import type { Board, Sent } from '../board/board';
  import { lateOf } from '../parts/busy';
  import { addressOf, besideAll } from '../router';
  import { isPost, placeOf } from '../writing/sent';
  import { isSame, type Placed } from './gathered.svelte';

  type Props = {
    /** Of all her swarms: a text can be refused while she is in another one. */
    boards: readonly Board[];
    /** The open post, or a comment in its discussion: there her words say it themselves. */
    open: Placed | null;
    /** The list is that of all swarms, and an answer is shown beside it. */
    isCommon?: boolean;
  };
  let { boards, open, isCommon = false }: Props = $props();

  const NUMBERS = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

  const openPost = $derived.by(() => {
    if (open === null) return null;
    const { board, item } = open;
    const kind = board.row(item)?.listed.kind;
    if (kind) return kind.type === 'comment' ? { board, item: kind.on } : open;
    const { post } = board.thread(item);
    return post && post !== 'gone' ? { board, item: post.item } : open;
  });
  /** Of each swarm in the order she pressed. The swarm whose first one is the oldest stands first. */
  const late = $derived(
    boards
      .map((board) =>
        board.unsettled.flatMap((sent) => {
          const { state, on } = sent;
          if (state.type !== 'refused' || state.refusal.code !== 'over_limit') return [];
          const isInSight = on !== null && isSame(openPost, { board, item: on });
          return isInSight ? [] : [{ board, sent, limit: state.refusal.limit }];
        }),
      )
      .toSorted(([a], [b]) => (a?.sent.written ?? 0) - (b?.sent.written ?? 0))
      .flat(),
  );
  const [first] = $derived(late);
  const several = $derived.by(() => {
    const { length } = late;
    const kind = late.some(({ sent }) => isPost(sent)) ? 'texts' : 'answers';
    return length > 1 ? `${NUMBERS[length - 2] ?? length} of your ${kind} are` : null;
  });
  function whereIs(swarm: string, sent: Sent): string {
    const { on } = sent;
    if (on === null) return placeOf(swarm, sent);
    const post = isCommon
      ? besideAll('', swarm, on)
      : addressOf(swarm, { source: { type: 'swarm' }, words: '', item: on });
    return post + HERS;
  }
</script>

<!-- What only loading again helps is said in the same place. -->
{#if first && !boards.some(({ isOutdated }) => isOutdated)}
  {const { board, sent, limit } = $derived(first)}
  <div role="status">
    <p>
      <b>
        {#if several}
          {several}
        {:else if isPost(sent)}
          Your new post is
        {:else if sent.whom}
          Your answer to <span>{sent.whom}</span> is
        {:else}
          Your answer is
        {/if}
        not posted yet.
      </b>
      <span>{lateOf(limit, { swarm: board.swarm, by: sent.by })}</span>
    </p>
    <a href={whereIs(board.swarm, sent)}>Show it</a>
  </div>
{/if}

<style>
  div {
    display: flex;
    flex: none;
    align-items: center;
    gap: 16px;
    min-height: 60px;
    padding: 10px 18px 10px 24px;
    box-shadow:
      inset -1px 0 var(--edge),
      inset 0 1px var(--edge);
    color: var(--text-2);
    font-size: 13px;
    line-height: 18px;
  }

  p {
    flex: 1;
  }

  /* Breaks between the two sentences if at all, and never in a name. */
  b,
  span {
    display: inline-block;
    text-wrap: balance;
  }

  b {
    margin-right: 4px;
    color: var(--text-1);
    font-weight: 500;
  }

  a {
    display: grid;
    flex: none;
    place-items: center;
    height: 32px;
    padding: 0 13px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-size: 14px;
    font-weight: 500;
    text-decoration: none;

    &:hover {
      background: var(--hover);
    }
  }

  :global([data-width='middle']) div,
  :global([data-width='narrow']) div {
    padding-inline: 20px 14px;
  }

  :global([data-width='phone']) div {
    padding-inline: 18px;
    box-shadow: inset 0 1px var(--edge);
  }
</style>
