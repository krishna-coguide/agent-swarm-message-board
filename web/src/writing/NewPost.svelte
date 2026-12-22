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
  import type { Attachment } from 'svelte/attachments';
  import type { Board } from '../board/board';
  import type { Width } from '../frame/width';
  import Posted from './Posted.svelte';
  import { isPost, type PostSent } from './sent';
  import { sheetPath, type Step } from './sheet';
  import Write from './Write.svelte';

  type Props = {
    board: Board;
    /** What was open, a post or a comment. Nothing of it goes with her unasked. */
    about: number | null;
    width: Width;
    onclose: () => void;
    /** Shows a post or a comment in the window. */
    onopen: (item: number) => void;
    /** Somebody has spoken in these topics, and sits down there in the side. */
    onsit: (name: string, topics: readonly string[]) => void;
  };
  let { board, about, width, onclose, onopen, onsit }: Props = $props();

  let areaWidth = $state(0);
  let areaHeight = $state(0);

  /** What this page has shown on its way, also from before a crash. */
  let last = $state.raw(untrack(() => board.unsettled.find(isPost)));
  /** Whom it was to tell when it was sent. */
  let lastTold = $state.raw<string[]>([]);
  const posted = $derived(last?.state.type === 'stored' ? last.state.answer.item : null);

  $effect(() => {
    if (posted !== null && last) untrack(() => onsit(board.me, last?.call.topics ?? []));
  });

  function follow(sent: PostSent, told: string[]): void {
    last = sent;
    lastTold = told;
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
    if (size === 'wide') return { width: textLeft - 50, height: 168, round: 28, inner: 40 };
    if (size === 'small') return { width: textLeft - 26, height: 110, round: 28, inner: 28 };
    return posted === null
      ? { width: 86, height: 82, round: 20, inner: 20 }
      : { width: 118, height: 112, round: 24, inner: 24 };
  });
  const outline = $derived(sheetPath(areaWidth, areaHeight, size === 'phone' ? 24 : 12, step));

  /** How much of the page lies under the keyboard of a phone. */
  let covered = $state(0);
  const followKeyboard: Attachment<HTMLElement> = (page) => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => {
      const { bottom } = page.getBoundingClientRect();
      // Whoever looks closer sees less of the page as well.
      covered = view.scale > 1 ? 0 : Math.max(0, bottom - view.offsetTop - view.height);
    };
    view.addEventListener('resize', measure);
    view.addEventListener('scroll', measure);
    return () => {
      view.removeEventListener('resize', measure);
      view.removeEventListener('scroll', measure);
    };
  };
</script>

<section
  aria-label="New post"
  data-size={size}
  style:--text-left="{textLeft}px"
  style:--column="{column}px"
  style:padding-bottom="{covered}px"
  bind:clientWidth={areaWidth}
  bind:clientHeight={areaHeight}
  {@attach followKeyboard}
>
  {#if areaWidth > 0 && (posted !== null || size === 'phone')}
    <svg width={areaWidth} height={areaHeight} aria-hidden="true"><path d={outline} /></svg>
  {/if}
  {#if last && posted !== null}
    <Posted
      {board}
      item={posted}
      sent={{
        title: last.call.title,
        body: last.call.body,
        topics: [...last.call.topics, ...last.call.new_topics],
        mentions: lastTold,
      }}
      {size}
      onfeed={onclose}
      {onopen}
    />
  {:else}
    <Write {board} {about} isPhone={size === 'phone'} {outline} {onclose} onsent={follow} />
  {/if}
</section>

<style>
  section {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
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
