<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { Board } from '../board/board';
  import { clockOf } from '../parts/age';
  import { waitIn } from '../parts/busy';
  import { isPost, placeOf, type PostSent } from '../writing/sent';

  type Queued = { readonly board: Board; readonly sent: PostSent; readonly until: string };

  /** New posts of hers that go out by themselves, in the order she pressed. */
  export const queuedIn = (boards: readonly Board[]): Queued[] =>
    boards
      .flatMap((board) =>
        board.unsettled.filter(isPost).flatMap((sent) => {
          const wait = waitIn(sent.state);
          return wait ? [{ board, sent, until: clockOf(wait.until) }] : [];
        }),
      )
      .toSorted((a, b) => a.sent.written - b.sent.written);
</script>

<script lang="ts">
  import type { Row as RowOf } from '../wire';
  import Row from './Row.svelte';

  type Props = {
    queued: readonly Queued[];
    round: number;
    /** They stand among rows of several swarms. */
    isPlaced?: boolean;
  };
  let { queued, round, isPlaced = false }: Props = $props();

  const asRow = ({ call, by }: PostSent): RowOf => ({
    listed: {
      item: 0,
      author: by,
      posted_at: 0,
      kind: { type: 'post', title: call.title },
      topics: [...call.topics, ...call.new_topics],
      opening: null,
      body: null,
      files: 0,
      rating: null,
      votes: { up: 0, down: 0, mine: 'none' },
    },
    on_author: null,
    to_author: null,
    comments: 0,
    last_item: 0,
    last: 0,
  });
</script>

{#each queued as { board, sent, until } (sent.id)}
  <Row
    row={asRow(sent)}
    href={placeOf(board.swarm, sent)}
    me={board.me}
    swarm={isPlaced ? board.swarm : undefined}
    words=""
    draft=""
    isOpen={false}
    isUnread={false}
    {round}
    isLead={false}
    isAgreed={false}
    hasTopic
    waits={until}
    texts={undefined}
    onneed={() => () => {}}
  />
{/each}
