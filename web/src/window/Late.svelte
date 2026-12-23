<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  /** At the end of an address: the page stands where her words are. */
  export const HERS = '#yours';

  export const NUMBERS = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
</script>

<script lang="ts">
  import type { Board, Sent } from '../board/board';
  import { notAtOnce } from '../parts/double';
  import Outdated from '../parts/Outdated.svelte';
  import { reasonOf } from '../parts/refusal';
  import { isUpdated } from '../parts/updated.svelte';
  import { addressOf, besideAll } from '../router';
  import { isPost, placeOf } from '../writing/sent';
  import { isSame, type Placed, postOf } from './gathered.svelte';

  type Props = {
    /** Of all her swarms: a text can be refused while she is in another one. */
    boards: readonly Board[];
    /** The open post, or a comment in its discussion: there her words say it themselves. */
    open: Placed | null;
    /** The list is that of all swarms, and an answer is shown beside it. */
    isCommon?: boolean;
  };
  let { boards, open, isCommon = false }: Props = $props();

  // Until it is known what she came for, that is all there is to compare.
  const openPost = $derived(postOf(open) ?? open);
  /** Of each swarm in the order she pressed. The swarm whose first one is the oldest stands first. */
  const outOfSight = (type: Sent['state']['type']) =>
    boards
      .map((board) =>
        board.unsettled
          .filter(({ state, on }) => {
            const isInSight = on !== null && isSame(openPost, { board, item: on });
            return state.type === type && !isInSight;
          })
          .map((sent) => ({ board, sent })),
      )
      .toSorted(([a], [b]) => (a?.sent.written ?? 0) - (b?.sent.written ?? 0))
      .flat();
  const refused = $derived(outOfSight('refused'));
  // What waits only for its answer is not here: with a bad line it would come and go all the time.
  const late = $derived(refused.length > 0 ? refused : outOfSight('unconfirmed'));
  const whyOf = ({ board, sent }: (typeof late)[number]) =>
    sent.state.type === 'refused'
      ? reasonOf(sent.state.refusal, board.swarm, sent)
      : `${late.length > 1 ? 'They' : 'It'} may be there already.`;
  const [first] = $derived(late);
  const why = $derived(first && whyOf(first));
  const hasOtherReasons = $derived(late.some((one) => whyOf(one) !== why));
  const several = $derived.by(() => {
    const { length } = late;
    const kind = late.some(({ sent }) => isPost(sent)) ? 'texts' : 'answers';
    return length > 1 ? `${NUMBERS[length - 2] ?? length} of your ${kind} are` : null;
  });
  const isRefused = $derived(boards.some(({ isOutdated }) => isOutdated));
  // Loaded anew without a server she would have no page at all.
  const canReload = $derived(boards.every(({ offlineSince }) => offlineSince === null));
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
{#if first && !isRefused}
  {const { board, sent } = $derived(first)}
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
        {refused.length > 0 ? 'not posted yet.' : 'not confirmed.'}
      </b>
      <span>{hasOtherReasons ? 'The first: ' : ''}{why}</span>
    </p>
    <a href={whereIs(board.swarm, sent)}>Show it</a>
  </div>
{:else if isUpdated() && !isRefused && boards[0]}
  <!-- It comes by itself, perhaps under a press that was meant for a row. And it keeps its height
    while it says nothing, or the last rows would slide. -->
  <div class={{ unseen: !canReload }} {@attach canReload && notAtOnce}>
    <Outdated unkept={boards[0].unkeptByUpdate} />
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

  /* Only the edge of the list goes on beside it. */
  .unseen {
    box-shadow: inset -1px 0 var(--edge);

    > :global(*) {
      visibility: hidden;
    }
  }

  /* What is said instead takes its place, and not one above it. */
  :global(.list:has(> .unseen) > [role='status']) {
    order: 1;
    height: 60px;
    margin-top: -60px;
  }

  p,
  div > :global(span) {
    flex: 1;
    overflow-wrap: anywhere;
  }

  /* Breaks between the two sentences if it can, and in a name only if that is longer than a line. */
  div :global(:is(b, span)) {
    display: inline-block;
    text-wrap: balance;
  }

  div :global(b) {
    margin-right: 4px;
    color: var(--text-1);
    font-weight: 500;
  }

  a,
  div > :global(button) {
    display: flex;
    flex: none;
    align-items: center;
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

  :global([data-width='phone']) .unseen {
    box-shadow: none;
  }
</style>
