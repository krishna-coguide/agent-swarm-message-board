<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board, MergedBest, PlacedRow } from '../board/board';
  import { begunIn } from '../parts/said';
  import { isUnread as isUnreadIn } from './choice.svelte';
  import { isSame, type Placed, placedOf, postOf } from './gathered.svelte';
  import Row from './Row.svelte';
  import type { Texts } from './texts.svelte';
  import type { Jump } from '../jump/search.svelte';

  type Props = {
    rows: readonly PlacedRow[];
    hrefOf: (swarm: string, item: number) => string;
    /** Marked where they stand. Empty if nothing is searched. */
    words?: string;
    open: Placed | null;
    /** The one row of the whole list that is. */
    lit: Placed | null;
    /** The reply to what is open is being written: there the text stands in its field. */
    isTouched: boolean;
    round: number;
    isLead?: boolean;
    /** Each says its swarm. */
    isPlaced?: boolean;
    hasTopic?: boolean;
    textsOf: (board: Board) => Texts | undefined;
    isUnread?: (one: PlacedRow) => boolean;
    /** While the field leads through them. */
    optionFor?: (one: PlacedRow) => ReturnType<Jump['optionOf']>;
    /** Why it stands higher than its votes and its age say. */
    liftOf?: (one: PlacedRow) => ReturnType<MergedBest['reasonFor']>;
  };
  let {
    rows,
    hrefOf,
    words = '',
    open,
    lit,
    isTouched,
    round,
    isLead = false,
    isPlaced = true,
    hasTopic = true,
    textsOf,
    isUnread = ({ board, row }) => isUnreadIn(board, row),
    optionFor = () => ({}),
    liftOf = () => null,
  }: Props = $props();

  const openPost = $derived(postOf(open));
</script>

{#each rows as one (`${one.board.swarm} ${one.row.listed.item}`)}
  {const { board, row } = $derived(one)}
  {const { item } = $derived(row.listed)}
  {const place = $derived(placedOf(one))}
  <!-- While she writes, her words stand in the field. -->
  {const isInField = $derived(isTouched && (isSame(place, open) || isSame(place, openPost)))}
  <Row
    {row}
    href={hrefOf(board.swarm, item)}
    me={board.me}
    swarm={isPlaced ? board.swarm : null}
    {words}
    draft={isInField ? '' : begunIn(board.draft(item))}
    isOpen={isSame(place, lit)}
    option={optionFor(one)}
    isUnread={isUnread(one)}
    {round}
    {isLead}
    isAgreed={false}
    {hasTopic}
    lift={liftOf(one)}
    texts={textsOf(board)?.of(item)}
    onneed={() => textsOf(board)?.want(item) ?? (() => {})}
  />
{/each}
