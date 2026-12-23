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
  import type { Board } from '../board/board';
  import type { Width } from '../frame/width';
  import { lookAt, move, type Places, type Stood } from './moment';
  import Posted from './Posted.svelte';
  import { type Brought, firstIn, type PostSent } from './sent';
  import { sheetPath, type Step } from './sheet';
  import Write from './Write.svelte';

  type Props = {
    board: Board;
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
    onopen: (item: number) => void;
    /** Somebody has spoken in these topics, and sits down there in the side. */
    onsit: (name: string, topics: readonly string[]) => void;
  };
  let {
    board,
    about,
    topic,
    opened = null,
    width,
    takeBrought = () => null,
    onclose,
    onfeed,
    onopen,
    onsit,
  }: Props = $props();

  let areaWidth = $state(0);
  let areaHeight = $state(0);

  /** What this page has shown on its way, also from before a crash. */
  let last = $state.raw(untrack(() => firstIn(board, opened)));
  let lastAsker = $state.raw<string | null>(null);
  const answer = $derived(last?.state.type === 'stored' ? last.state.answer : null);
  const posted = $derived(answer?.item ?? null);

  export function isPosted(): boolean {
    return posted !== null;
  }

  function follow(sent: PostSent, asker: string | null): void {
    last = sent;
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
    <Posted
      {board}
      sent={{
        item: answer.item,
        posted_at: answer.posted_at,
        author: board.me,
        kind: { type: 'post', title: last.call.title },
        body: last.call.body,
        topics: [...last.call.topics, ...last.call.new_topics],
        mentions: answer.told,
        files: last.uploads.shown,
        rating: null,
        votes: { up: 0, down: 0, mine: 'none' },
      }}
      told={answer.told}
      {size}
      asker={lastAsker}
      arrive={stood && arrive}
      {onsit}
      {onfeed}
      {onopen}
    />
  {:else}
    <Write
      {takeBrought}
      {board}
      {about}
      {topic}
      {opened}
      isPhone={size === 'phone'}
      {outline}
      {onclose}
      onsent={follow}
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
