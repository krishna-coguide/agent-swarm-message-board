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
  import { keepWriting } from '../parts/double';
  import { isForInput, isInSearch, isTyping } from '../parts/keys';
  import Offline, { onlyOut } from '../parts/Offline.svelte';
  import Outdated from '../parts/Outdated.svelte';
  import { isForPost, stands } from '../jump/keys';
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
    /** Her boards in all her swarms. */
    among: readonly Board[];
    /** Whose page the list is. */
    author: string | null;
    newPost: string;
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
    among,
    author,
    newPost,
    letIn,
    kept,
  }: Props = $props();
  const { width, isUnfolded, isBehind, covered } = $derived(room);

  /** The way back with its arrow, three dots and the gaps, in pixels. */
  const BACK_PX = 80;
  let wayWidth = $state(Infinity);

  const board = $derived(open?.board);
  const key = $derived(open && keyOf(open.board.swarm, open.item));
  /** What has come on a post she follows, as it was when she opened it: read, nothing of it is new. */
  const news = $derived.by(() => {
    void [board, key];
    return untrack(() => open?.board.newsAround(open.item)) ?? [];
  });
  /** Then the post stands there with all of it, and not only the comment that the list shows. */
  function itemOf({ board, item }: { board: Board; item: number }, news: readonly number[]) {
    const kind = news.length ? board.row(item)?.listed.kind : undefined;
    return kind?.type === 'comment' ? kind.on : item;
  }
  const isGone = $derived(open?.board.thread(itemOf(open, news)).post === 'gone');
  const standing = $derived(open?.board.thread(itemOf(open, news)).post ? key : null);
  $effect(() => {
    if (standing !== null) return stands(standing);
  });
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
      isForInput(event) ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    if (event.key === 'Escape') return goBack(event);
    // With letters in it the field leads through the rows itself.
    if (isInSearch(event) && width !== 'phone') {
      if (event.key !== 'ArrowDown') return;
      event.preventDefault();
      return step(1, true);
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

  /** What is read in the place of the post turns its pages, and the keys of the post rest. */
  function actionOf(event: KeyboardEvent): (() => void) | undefined {
    const { shiftKey, repeat, target } = event;
    const pressed = target instanceof Element ? target.closest('button, a') : null;
    switch (event.key) {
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
      case 'Home':
      case 'End':
        // In the list and in what is opened the browser does it, and with Shift it takes in more words.
        if (!post || opened || shiftKey || pressed?.closest('section.list')) return;
        return () => post?.turnTo(event.key === 'Home' ? 'start' : 'end');
      case 'Enter':
        if (opened || (pressed && pressed.ariaCurrent !== 'true')) return;
        // Also one that does nothing, or the browser would follow the link of the open row.
        return () => {
          if (key !== null && isForPost(event, key)) post?.unfold();
        };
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

<svelte:window onkeydown={press} onpointerdown={touch} onclick={touch} onwheel={touch} />

<div
  class={{
    window: true,
    stepping: isStepping,
    reading: open ?? lost ?? instead,
    covered: isUnfolded && width !== 'phone',
  }}
  bind:this={root}
  {@attach keepWriting}
>
  {@render list(isTouched)}
  <section class="post" aria-label="Open post">
    {#if width === 'phone' && !opened}
      <div class="way" bind:clientWidth={wayWidth}>
        <button type="button" data-leads onclick={() => goBackTo(closed)}>
          <Icon name="back" size={20} /><b>{name}</b>
        </button>
        {#if open && isSeveral && open.board.offlineSince === null}
          <span class="swarm"><Icon name="swarm" size={13} />{open.board.swarm}</span>
        {:else if open}
          <Offline
            board={open.board}
            swarm={onlyOut(open.board, among)}
            room={wayWidth - BACK_PX}
          />
        {/if}
      </div>
      {#if open?.board.isOutdated}
        <p class="outdated"><Outdated unkept={open.board.unkeptByUpdate} isApart /></p>
      {/if}
    {/if}
    {#if nobody}
      <Nowhere {nobody} />
    {:else if lost}
      <Nowhere address={lost} />
    {:else if isGone}
      <Nowhere address={location.host + location.pathname + location.search} post={open?.item} />
    {:else if open && key !== null}
      <!-- Another name can have come in there meanwhile, and what is begun is not his. -->
      {#key board}
        {#key key}
          <!-- Taken once. After an error elsewhere on the page the post before can stay in sight, and
            then no reply and no vote may follow the address to another one. -->
          {const drawn = untrack(() => ({ board: open.board, item: open.item, news }))}
          <!-- It stays as it is while a file is read in its place. -->
          <div class={{ whole: true, under: opened }} inert={opened !== null}>
            <Post
              bind:this={post}
              board={drawn.board}
              item={itemOf(drawn, drawn.news)}
              news={drawn.news}
              rowItem={isInbox && drawn.news.length ? drawn.item : null}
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

  .way {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    padding-right: 18px;

    /* A long name ends in dots before what stands beside it. */
    button {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      height: 48px;
      padding: 0 12px 0 10px;
      color: var(--text-2);
      font-size: 15px;
      font-weight: 500;

      > :global(svg) {
        flex: none;
      }
    }

    b {
      overflow: hidden;
      font-weight: inherit;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .swarm {
    display: flex;
    flex: none;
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
