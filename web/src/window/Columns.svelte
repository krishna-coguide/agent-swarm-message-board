<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  /** Two swarms give out the same numbers. */
  export const keyOf = (swarm: string, item: number) => `${swarm} ${item}`;
</script>

<script lang="ts">
  import { type Snippet, untrack } from 'svelte';
  import type { Board } from '../board/board';
  import type { Room } from '../frame/Frame.svelte';
  import { openedAt } from '../files/opened';
  import Opened from '../files/Opened.svelte';
  import { setPlace } from '../files/shown';
  import Icon from '../parts/Icon.svelte';
  import { DOUBLE_MS } from '../parts/double';
  import { isInSearch, isTyping } from '../parts/keys';
  import Offline from '../parts/Offline.svelte';
  import Outdated from '../parts/Outdated.svelte';
  import { goBackTo, goTo } from '../router';
  import Nowhere from './Nowhere.svelte';
  import Post from './Post.svelte';
  import { ROWS } from './rows';

  type Props = {
    room: Room;
    /** The list, which says by itself what is open in it. `isTouched`: the reply to that is being
     * written since it was opened. */
    list: Snippet<[isTouched: boolean]>;
    /** What the list is called. */
    name: string;
    /** `file` is read in the place of the post. */
    open: { board: Board; item: number; file: number | undefined } | null;
    /** What stands in the place of a post, and turns its own pages. Then nothing is open. */
    instead?: { view: Snippet; turn: (pages: 1 | -1) => void } | null;
    /** An address that leads nowhere, as it was typed. Then nothing is open. */
    lost?: string;
    /** A name that nobody has. Then nothing is open either. */
    nobody?: string;
    /** The same list without the open post, for the phone, where the post covers it. */
    closed: string;
    /** That list with the swarm of the open post, to which the number of an item is added. */
    beside: string;
    /** Where Escape leads, or what it closes. Null where there is nothing behind. */
    back: string | (() => void) | null;
    isSearch: boolean;
    /** Nobody pressed the open post: it is what the list begins with. */
    isUnasked: boolean;
    /** What lies open beside it still counts as unread. */
    isInbox: boolean;
    /** Rows of several swarms stand together, so the open post says its own where its row is out of sight. */
    isSeveral?: boolean;
    /** Whose page the list is. */
    author: string | null;
    newPost: string;
    /** Opens the first of what is found. */
    enter?: () => void;
    letIn: () => void;
    /** How the open post was left when another page came in between: what was unfolded, and how far
     * it was scrolled. */
    kept: { whole: string[]; key: string | null; top: number };
  };
  let {
    room,
    list,
    name,
    open,
    instead = null,
    lost,
    nobody,
    closed,
    beside,
    back,
    isSearch,
    isUnasked,
    isInbox,
    isSeveral = false,
    author,
    newPost,
    enter = () => {},
    letIn,
    kept,
  }: Props = $props();
  const { width, isUnfolded, isBehind, covered } = $derived(room);

  const board = $derived(open?.board);
  const key = $derived(open && keyOf(open.board.swarm, open.item));
  /** What has come on a post she follows, as it was when she opened it: read, nothing of it is new. */
  const news = $derived.by(() => {
    void [board, key];
    return untrack(() => open?.board.newsAround(open.item)) ?? [];
  });
  /** Then the post stands there with all of it, and not only the comment that the list shows. */
  const item = $derived.by(() => {
    if (!open) return null;
    const kind = news.length ? open.board.row(open.item)?.listed.kind : undefined;
    return kind?.type === 'comment' ? kind.on : open.item;
  });
  const isGone = $derived(
    open !== null && item !== null && open.board.thread(item).post === 'gone',
  );
  let isTouched = $state(false);
  $effect(() => {
    void board;
    isTouched = false;
    fresh = null;
    if (start?.key !== key) start = null;
  });

  let whole = $state.raw(untrack(() => kept.whole));
  // Only for the post that lay open then, until another one is opened.
  let start = $state.raw(untrack(() => (kept.key === key ? { key, top: kept.top } : null)));
  // With `j` and `k` the open row is marked well enough without a ring.
  let isStepping = $state(false);
  // Not state: only the next step looks at it.
  let fresh: string | null = null;
  let root = $state<HTMLElement>();
  let post = $state<Post>();
  let page = $state<Opened>();

  /** The address of an item in this list, or of a file that goes with it. */
  function placeOf(item: number, file?: number): string {
    const query = new URLSearchParams({ item: String(item), ...(file && { file: String(file) }) });
    return `${beside}${beside.includes('?') ? '&' : '?'}${query}`;
  }
  setPlace(placeOf);
  const opened = $derived(open?.file ? openedAt(open.board, open.item, open.file) : null);

  /** It has just come in, and the next `j` leads to it. */
  export function showFresh(address: string): void {
    fresh = address;
  }

  /** From the row with the focus, or else from the open one. A member among what was found is only
   * reached: his page would take the place of the list. */
  function step(by: 1 | -1, isFromField = false) {
    const rows = [...(root?.querySelectorAll<HTMLAnchorElement>(ROWS) ?? [])];
    const focused = rows.findIndex((row) => row === document.activeElement);
    const at = focused < 0 ? rows.findIndex((row) => row.ariaCurrent) : focused;
    let next = rows[at < 0 || isFromField ? 0 : at + by];
    if (by === 1 && !isFromField) {
      // The number alone could be that of another swarm.
      next = rows.find((row) => row.getAttribute('href') === fresh) ?? next;
      fresh = null;
    }
    if (!next) return;
    isStepping = true;
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest' });
    if (next.dataset.item || next.dataset.swarm) goTo(next.href, 'replace');
  }

  /** One step back. What is being read stays, except on the phone, where it covers the list. */
  function goBack(event: KeyboardEvent) {
    if (document.querySelector(':popover-open')) return;
    if (!opened && !isTyping(event) && post?.lookAway()) return;
    if (open && opened) goBackTo(placeOf(open.item));
    else if (width === 'phone' && (open || lost || instead)) goBackTo(closed);
    else if (isTyping(event) && !isSearch) (event.target as HTMLElement).blur();
    else if (isSearch || room.search.isAtHead) room.search.leave();
    else if (typeof back === 'string') goBackTo(back);
    else back?.();
  }

  function unfold() {
    if (key !== null) whole = kept.whole = [...whole, key];
  }

  function press(event: KeyboardEvent) {
    if (event.key === 'Tab') isStepping = false;
    if (
      isBehind ||
      event.defaultPrevented ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    if (event.key === 'Escape') return goBack(event);
    // On the phone Enter closes the keyboard, and the list is in sight.
    if (isInSearch(event) && width !== 'phone') {
      if (event.key === 'ArrowDown') step(1, true);
      else if (event.key === 'Enter' && isSearch) enter();
      else return;
      event.preventDefault();
      return;
    }
    if (isTyping(event)) return;
    const does = actionOf(event);
    if (!does) return;
    event.preventDefault();
    does();
  }

  /** A hand on the open post, or on its row. */
  function touch({ target }: Event) {
    if (target instanceof Element && target.closest('section.post, [data-item][aria-current]'))
      post?.use();
  }

  let pressedAt = -DOUBLE_MS;
  /** Whoever presses a button while she writes goes on writing, unless it leads elsewhere by itself.
   * Without the caret her next letters would be keys, and vote. Those of the reply know it better. */
  function keepCaret(event: MouseEvent) {
    const { target, timeStamp } = event;
    const button = target instanceof Element && root?.contains(target) && target.closest('button');
    const isField = target instanceof Element && target.matches('input, textarea');
    // The second press of a double one may find something else there. By finger only Chromium counts
    // the two as one.
    const isSecond = timeStamp - pressedAt < DOUBLE_MS && !isField;
    const isPress = button ? !button.form : isSecond;
    if (button || isSecond) pressedAt = timeStamp;
    if (isPress && document.activeElement?.matches('textarea')) event.preventDefault();
  }

  /** What is read in the place of the post turns its pages, and the keys of the post rest. */
  function actionOf({ key, shiftKey, repeat, target }: KeyboardEvent): (() => void) | undefined {
    const pressed = target instanceof Element ? target.closest('button, a') : null;
    switch (key) {
      case 'j':
      case 'ArrowDown':
        return () => step(1);
      case 'k':
      case 'ArrowUp':
        return () => step(-1);
      case ' ':
        return pressed?.matches('button')
          ? undefined
          : () => (page ?? post ?? instead)?.turn(shiftKey ? -1 : 1);
      case 'PageDown':
        return () => (page ?? post ?? instead)?.turn(1);
      case 'PageUp':
        return () => (page ?? post ?? instead)?.turn(-1);
      case 'Enter':
        if (opened) return;
        return !pressed || pressed.ariaCurrent === 'true' ? () => post?.unfold() : undefined;
      case 'u':
        return repeat || opened ? undefined : () => post?.press('up');
      case 'd':
        return repeat || opened ? undefined : () => post?.press('down');
      case 'w':
        return repeat ? undefined : () => void (page ?? post)?.look();
      case 'r':
        return opened ? undefined : () => post?.write();
      case 'c':
        return () => goTo(newPost, 'push');
      case 'n':
        return letIn;
    }
  }
</script>

<svelte:window
  onkeydown={press}
  onpointerdown={touch}
  onmousedown={keepCaret}
  onclick={touch}
  onwheel={touch}
/>

<div
  class={{
    window: true,
    stepping: isStepping,
    reading: open ?? lost ?? instead,
    covered: isUnfolded && width !== 'phone',
  }}
  bind:this={root}
>
  {@render list(isTouched)}
  <section class="post" aria-label="Open post">
    {#if width === 'phone' && !opened}
      <div class="top">
        <button type="button" class="back" aria-label={name} onclick={() => goBackTo(closed)}>
          <Icon name="back" size={20} />
          <span class="name"><i></i><b>{name}</b></span>
        </button>
        {#if open && isSeveral && open.board.offlineSince === null}
          <span class="swarm"><Icon name="swarm" size={13} />{open.board.swarm}</span>
        {:else if open}
          <Offline board={open.board} />
        {/if}
      </div>
      {#if open?.board.isOutdated}
        <p class="outdated"><Outdated unkept={open.board.unkept} isApart /></p>
      {/if}
    {/if}
    {#if nobody}
      <Nowhere {nobody} />
    {:else if lost}
      <Nowhere address={lost} />
    {:else if isGone}
      <Nowhere address={location.host + location.pathname + location.search} post={open?.item} />
    {:else if open && key !== null && item !== null}
      <!-- Another name can have come in there meanwhile, and what is begun is not his. -->
      {#key board}
        {#key key}
          <!-- It stays as it is while a file is read in its place. -->
          <div class={{ whole: true, under: opened }} inert={opened !== null}>
            <Post
              bind:this={post}
              board={open.board}
              {item}
              {news}
              isWhole={whole.includes(key)}
              {isUnasked}
              isInInbox={isInbox}
              {isSeveral}
              besideAuthor={author}
              isCovering={width === 'phone'}
              {covered}
              onunfold={unfold}
              ontouch={() => (isTouched = true)}
              top={start?.key === key ? start.top : 0}
              onscrolled={(top) => Object.assign(kept, { key, top })}
            />
          </div>
        {/key}
      {/key}
      {#if opened}
        {#key `${open.item} ${opened.file.name}`}
          <Opened bind:this={page} board={open.board} {opened} back={placeOf(open.item)} />
        {/key}
      {/if}
    {:else if instead}
      {@render instead.view()}
    {/if}
  </section>
</div>

<style>
  .window {
    display: grid;
    grid-template-columns: 480px 1fr;
    min-height: 0;
  }

  .post {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--sheet);
  }

  .whole {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  /* Out of sight for the browser too, or what comes in under a file would count as read. */
  .under {
    position: absolute;
    translate: -200vw;
    visibility: hidden;
    inset: 0;
  }

  .stepping :global(a[aria-current]:focus-visible) {
    outline: 0;
  }

  /* Without a connection a long name makes room, whole, or the text would jump while she reads. */
  .top {
    display: flex;
    flex: none;
    justify-content: space-between;

    > :global(span) {
      margin: 11px 18px 11px 0;
    }
  }

  /* Without room for all of it, it wraps out of sight. */
  .name {
    display: flex;
    flex-wrap: wrap;
    overflow: hidden;
    height: 20px;
    line-height: 20px;
  }

  i {
    width: 1px;
    height: 20px;
    margin-right: -1px;
  }

  b {
    font-weight: inherit;
    white-space: nowrap;
  }

  .back {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: 4px;
    height: 48px;
    padding: 0 18px 0 10px;
    color: var(--text-2);
    font-size: 15px;
    font-weight: 500;
  }

  .swarm {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    color: var(--text-3);
    font-size: 13px;
  }

  /* The strip at the foot of the list is covered. */
  .outdated {
    display: flex;
    flex: none;
    gap: 14px;
    justify-content: space-between;
    padding: 0 18px 10px;
    font-size: 13px;

    :global(:is(b, button)) {
      color: var(--text-1);
      font-weight: 500;
    }
  }

  /* The side lies over the list. */
  .covered :global(.list) {
    opacity: 0.45;
  }

  :global([data-width='middle']) .window {
    grid-template-columns: 344px 1fr;
  }

  :global([data-width='narrow']) .window {
    grid-template-columns: 292px 1fr;
  }

  :global([data-width='phone']) {
    .window {
      grid-template-columns: 1fr;
    }

    .post {
      position: fixed;
      z-index: 2;
      inset: 0;
      visibility: hidden;
      transform: translateX(100%);
      transition:
        transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1),
        visibility 0s 0.26s;
    }

    .reading .post {
      visibility: visible;
      transform: none;
      transition: transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    :global([data-width]) .window .post {
      transition: none;
    }
  }
</style>
