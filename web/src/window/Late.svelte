<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  /** At the end of an address: the page stands where her words are. */
  export const HERS = '#yours';
</script>

<script lang="ts">
  import type { Board, Sent } from '../board/board';
  import { lateOf } from '../parts/busy';
  import { addressOf, sentPostIn } from '../router';
  import { isPost } from '../writing/sent';

  type Props = {
    board: Board;
    /** The open post, or a comment in its discussion: there her words say it themselves. */
    open: number | null;
  };
  let { board, open }: Props = $props();

  const NUMBERS = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

  const openPost = $derived.by(() => {
    if (open === null) return null;
    const kind = board.row(open)?.listed.kind;
    if (kind) return kind.type === 'comment' ? kind.on : open;
    const { post } = board.thread(open);
    return post && post !== 'gone' ? post.item : open;
  });
  const late = $derived(
    board.unsettled.flatMap((sent) => {
      const { state, on } = sent;
      if (state.type !== 'refused' || state.refusal.code !== 'over_limit') return [];
      return on !== null && on === openPost ? [] : [{ sent, limit: state.refusal.limit }];
    }),
  );
  const [first] = $derived(late);
  const several = $derived.by(() => {
    const { length } = late;
    const kind = late.some(({ sent }) => isPost(sent)) ? 'texts' : 'answers';
    return length > 1 ? `${NUMBERS[length - 2] ?? length} of your ${kind} are` : null;
  });
  const whereIs = ({ id, on }: Sent) =>
    on === null
      ? sentPostIn(board.swarm, id)
      : addressOf(board.swarm, { source: { type: 'swarm' }, words: '', item: on }) + HERS;
</script>

<!-- What only loading again helps is said in the same place. -->
{#if first && !board.isOutdated}
  <div role="status">
    <p>
      <b>
        {#if several}
          {several}
        {:else if isPost(first.sent)}
          Your new post is
        {:else if first.sent.whom}
          Your answer to <span>{first.sent.whom}</span> is
        {:else}
          Your answer is
        {/if}
        not posted yet.
      </b>
      <span>{lateOf(first.limit, { swarm: board.swarm, by: first.sent.by })}</span>
    </p>
    <a href={whereIs(first.sent)}>Show it</a>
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
