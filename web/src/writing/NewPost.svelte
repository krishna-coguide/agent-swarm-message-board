<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  /** How much room the page has. `wide` holds the large birds. */
  type Size = 'wide' | 'small' | 'phone';

  const COLUMN = 590;
  /** How much larger title and text are once they are posted. */
  const GROWTH = 33 / 26;
  /** What stays free at the right of the finished post. */
  const RIGHT = 32;
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { Board, Together } from '../board/board';
  import type { Width } from '../frame/width';
  import { amongAll, inSwarm } from './desk';
  import { lookAt, move, type Places, type Stood } from './moment';
  import Posted from './Posted.svelte';
  import { type Brought, type Own, ownAmong, ownIn } from './sent';
  import { sheetPath, type Step } from './sheet';
  import Write from './Write.svelte';

  type Where =
    | { board: Board; together: Together }
    /** No swarm is open, and the topic says which one it is for. */
    | {
        board: null;
        together: Together;
        /** Her name until then. */
        me: string;
        /** The board of what was open. */
        askedIn: Board | null;
        /** To where that swarm lets her in again. New post opens with the same words afterwards. */
        ondoor: (swarm: string) => void;
      };
  type Props = Where & {
    /** What was open, a post or a comment. Nothing of it goes with her unasked. */
    about: number | null;
    /** The topic she stood in. */
    topic: string | null;
    /** A post of hers that she has opened, by its `id`. */
    opened?: string | null;
    width: Width;
    /** What she brings from the page before, where she has begun it a moment ago, or null. */
    takeBrought?: () => Brought | null;
    /** Back to where she came from. Null where it stands in the topic itself. */
    onclose: (() => void) | null;
    /** From the finished post. */
    onfeed: () => void;
    /** Shows a post or a comment in the window. */
    onopen: (item: number, board: Board) => void;
    /** Somebody has spoken in these topics, and sits down there in the side. */
    onsit: (name: string, topics: readonly string[], board: Board) => void;
  };
  let {
    about,
    topic,
    opened = null,
    width,
    takeBrought = () => null,
    onclose,
    onfeed,
    onopen,
    onsit,
    ...where
  }: Props = $props();

  let areaWidth = $state(0);
  let areaHeight = $state(0);

  const brought = untrack(() => takeBrought());
  /** What this page has shown on its way, also from before a crash. */
  let last = $state.raw(
    untrack(() => {
      if (!where.board) {
        // Another one that she has begun comes now, not under her hands, nor under a file that is still
        // being read for this one.
        if (!where.together.uploads.isAdding) where.together.draft.look();
        return ownAmong(where.together.boards, opened);
      }
      const own = ownIn(where.board, opened);
      // Written on, a refused one takes in what lies in its draft: that would be both in one post. So
      // would the files that she brings, which are not in the draft yet.
      if (!own && !brought?.files.length) where.together.takeOver();
      return own;
    }),
  );
  /** A post that was not taken is written on where it was begun, whatever address shows it. */
  const desk = untrack(() => {
    const own = last?.sent.from === null ? last.board : last ? null : where.board;
    return own
      ? inSwarm(own, where.together)
      : amongAll(where.together, where.board ? where.board.me : where.me);
  });
  let lastAsker = $state.raw<string | null>(null);
  const answer = $derived(last?.sent.state.type === 'stored' ? last.sent.state.answer : null);
  const posted = $derived(answer?.item ?? null);

  export function isPosted(): boolean {
    return posted !== null;
  }

  function follow(own: Own, asker: string | null): void {
    last = own;
    lastAsker = asker;
  }

  const size = $derived<Size>(width === 'phone' ? 'phone' : areaWidth >= 1020 ? 'wide' : 'small');
  /** Where the text begins, from the left edge of the area. With enough room the text of the
   * finished post, which is larger, stands in the middle. */
  const textLeft = $derived(
    { wide: Math.max(240, (areaWidth - COLUMN * GROWTH) / 2), small: 144, phone: 18 }[size],
  );
  const column = $derived(
    {
      wide: COLUMN,
      small: Math.min(COLUMN, (areaWidth - textLeft - RIGHT) / GROWTH),
      phone: areaWidth - 2 * textLeft,
    }[size],
  );
  const step = $derived.by((): Step => {
    if (size === 'wide')
      return { width: textLeft - 50, height: 168, round: 28, inner: 40, corner: 28 };
    if (size === 'small')
      return { width: textLeft - 26, height: 110, round: 28, inner: 28, corner: 28 };
    return posted === null
      ? { width: 86, height: 82, round: 20, inner: 20, corner: 20 }
      : { width: 118, height: 112, round: 24, inner: 24, corner: 24 };
  });
  const outline = $derived(
    sheetPath(
      { left: 0, top: 0, right: areaWidth, bottom: areaHeight },
      size === 'phone' ? 24 : 12,
      step,
    ),
  );

  let area: HTMLElement;
  /** From here "Posted." comes. Null: it stands there at once. */
  let stood = $state.raw<Stood | null>(null);
  /** The sheet on its way. */
  let opening = $state.raw<string | null>(null);

  // Before anything of the cards is taken away.
  $effect.pre(() => {
    if (posted === null || prefersReducedMotion.current) return;
    if (untrack(() => size) !== 'phone') stood = untrack(() => lookAt(area));
  });

  async function arrive(places: Places, openBeak: (degrees: number) => void): Promise<void> {
    if (!stood) return;
    const stands = { ...places, step, width: areaWidth, height: areaHeight };
    await move(area, stood, stands, { sheet: (path) => (opening = path), beak: openBeak });
    opening = null;
  }
</script>

<section
  bind:this={area}
  aria-label="New post"
  data-size={size}
  style:--text-left="{textLeft}px"
  style:--column="{column}px"
  bind:clientWidth={areaWidth}
  bind:clientHeight={areaHeight}
>
  {#if areaWidth > 0 && (posted !== null || size === 'phone')}
    <svg width={areaWidth} height={areaHeight} aria-hidden="true">
      <path d={opening ?? outline} />
    </svg>
  {/if}
  {#if last && answer}
    {const { board, sent } = $derived(last)}
    <Posted
      {board}
      sent={{
        item: answer.item,
        posted_at: answer.posted_at,
        author: board.me,
        kind: { type: 'post', title: sent.call.title },
        body: sent.call.body,
        topics: [...sent.call.topics, ...sent.call.new_topics],
        mentions: answer.told,
        files: sent.uploads.shown,
        rating: null,
        votes: { up: 0, down: 0, mine: 'none' },
      }}
      told={answer.told}
      {size}
      asker={lastAsker}
      arrive={stood && arrive}
      onsit={(name, topics) => onsit(name, topics, board)}
      {onfeed}
      onopen={(item) => onopen(item, board)}
    />
  {:else}
    <Write
      {brought}
      {desk}
      first={last}
      {about}
      askedIn={where.board ?? where.askedIn}
      {topic}
      isPhone={size === 'phone'}
      {outline}
      {onclose}
      onsent={follow}
      ondoor={where.board ? null : where.ondoor}
    />
  {/if}
</section>

<style>
  section {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    container: writing / inline-size;
    isolation: isolate;
  }

  svg {
    position: absolute;
    z-index: -1;
    top: 0;
    left: 0;
  }

  path {
    fill: var(--sheet);
    stroke: var(--edge);
  }
</style>
