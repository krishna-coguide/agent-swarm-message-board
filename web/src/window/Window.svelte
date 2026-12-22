<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board } from '../board/board';
  import type { Room } from '../frame/Frame.svelte';
  import { type Go, goTo, newPostIn, type View } from '../router';
  import { type Choice, rowsOf } from './choice.svelte';
  import { emptyTopicIn } from '../parts/emptyTopic';
  import Icon from '../parts/Icon.svelte';
  import { isTyping } from '../parts/keys';
  import List, { nameOf } from './List.svelte';
  import Offline from '../parts/Offline.svelte';
  import Post from './Post.svelte';

  // Not spread: then everything that reads the board would run again with each change of the room.
  type Props = {
    board: Board;
    choice: Choice;
    view: View;
    go: Go;
    room: Room;
    /** Who sits at the field of this post, on the way out of the first morning. */
    staying?: { post: number; names: string[] } | null;
  };
  let { board, choice, view, go, room, staying = null }: Props = $props();
  const { width, isUnfolded, isBehind, covered, moving } = $derived(room);

  const list = $derived(board.list(view.source, view.words));
  const isFeed = $derived(view.source.type === 'swarm' && !view.words);
  const isInbox = $derived(view.source.type === 'inbox' && !view.words);
  // Whoever opens the Inbox has seen its number, and comes for what is new. Before the first one is
  // chosen below.
  $effect.pre(() => {
    if (!isInbox) return;
    untrack(() => list.waiting && list.letIn());
  });
  const isListed = $derived((isFeed ? choice.leads : list.rows) !== null);

  const firstInFeed = $derived.by(() => {
    const { leads } = choice;
    if (!leads) return null;
    const [newest] = untrack(() => rowsOf(board.list({ type: 'swarm' }, '')));
    return leads.forYou[0] ?? leads.agreed[0] ?? newest?.listed.item ?? null;
  });

  // Without an item in the address the open post stays if it is in the list, else its first one
  // opens. Beside an empty list, or an Inbox with nothing new, it stays, or the feed's first one
  // opens. Decided once for each list: new rows never change what is being read.
  const first = $derived.by(() => {
    const [shown, inFeed] = [list, firstInFeed];
    // While somebody types a search, what was being read stays beside it.
    if (view.words && choice.lastOpen !== null) return choice.lastOpen;
    if (!isListed) return null;
    return untrack(() => {
      const rows = rowsOf(shown);
      const numbers = rows.map(({ listed }) => listed.item);
      const { lastOpen } = choice;
      const isQuiet =
        !isFeed && (!rows.length || (isInbox && !rows.some((row) => shown.isNew(row))));
      if (lastOpen !== null && (isQuiet || numbers.includes(lastOpen))) return lastOpen;
      return isFeed || isQuiet ? inFeed : (numbers[0] ?? null);
    });
  });
  const open = $derived(view.item ?? (width === 'phone' ? null : first));
  // The post whose reply is being written since it was opened.
  let touched = $state<number | null>(null);
  $effect(() => {
    if (open !== null) choice.lastOpen = open;
    touched = null;
  });

  function onletin(isMany: boolean): void {
    void moving.again();
    if (!isMany || width === 'phone') return;
    // The feed begins anew, and so does what is read beside it.
    choice.lastOpen = null;
    if (view.item !== null) go({ ...view, item: null }, 'replace');
  }

  let whole = $state.raw<number[]>([]);
  // With `j` and `k` the open row is marked well enough without a ring.
  let isStepping = $state(false);
  let root = $state<HTMLElement>();
  let listed = $state<List>();
  let post = $state<Post>();

  function step(by: 1 | -1) {
    const rows = [...(root?.querySelectorAll<HTMLElement>('a[data-item]') ?? [])];
    const at = rows.findIndex((row) => row.ariaCurrent);
    const next = rows[at < 0 ? 0 : at + by];
    if (!next) return;
    isStepping = true;
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest' });
    go({ ...view, item: Number(next.dataset.item) }, 'replace');
  }

  /** One step back. What is being read stays, except on the phone, where it covers the list. */
  function goBack(event: KeyboardEvent) {
    if (document.querySelector(':popover-open')) return;
    if (width === 'phone' && open !== null) go({ ...view, item: null }, 'push');
    else if (view.words) go({ ...view, words: '', item: open }, 'push');
    else if (isTyping(event)) (event.target as HTMLElement).blur();
    else if (view.source.type === 'author' && view.item !== null)
      go({ ...view, item: null }, 'push');
    else if (view.source.type !== 'swarm')
      go({ source: { type: 'swarm' }, words: '', item: open }, 'push');
  }

  function unfold() {
    if (open !== null) whole = [...whole, open];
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
    if (isTyping(event)) return;
    const does = actionOf(event);
    if (!does) return;
    event.preventDefault();
    does();
  }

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
        return pressed?.matches('button') ? undefined : () => post?.turn(shiftKey ? -1 : 1);
      case 'PageDown':
        return () => post?.turn(1);
      case 'PageUp':
        return () => post?.turn(-1);
      case 'Enter':
        return !pressed || pressed.ariaCurrent === 'true' ? () => post?.unfold() : undefined;
      case 'u':
        return repeat ? undefined : () => post?.press('up');
      case 'd':
        return repeat ? undefined : () => post?.press('down');
      case 'r':
        return () => post?.write();
      case 'c':
        return () => goTo(newPostIn(board.swarm, open, emptyTopicIn(board, view)), 'push');
      case 'n':
        return () => listed?.letIn();
    }
  }
</script>

<svelte:window onkeydown={press} />

<div
  class={{
    window: true,
    stepping: isStepping,
    reading: open !== null,
    covered: isUnfolded && width !== 'phone',
  }}
  bind:this={root}
>
  <List bind:this={listed} {board} {choice} {view} {open} {touched} {onletin} />
  <section class="post" aria-label="Open post">
    {#if width === 'phone'}
      <button type="button" class="back" onclick={() => go({ ...view, item: null }, 'push')}>
        <Icon name="back" size={20} />{nameOf(view)}
      </button>
      <span class="offline"><Offline {board} /></span>
    {/if}
    {#if open !== null}
      {#key open}
        <Post
          bind:this={post}
          {board}
          item={open}
          isWhole={whole.includes(open)}
          isInInbox={isInbox}
          isCovering={width === 'phone'}
          {covered}
          onunfold={unfold}
          ontouch={() => (touched = open)}
          staying={staying?.post === open ? staying.names : []}
        />
      {/key}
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
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--sheet);
  }

  .stepping :global(a[aria-current]:focus-visible) {
    outline: 0;
  }

  .back {
    display: flex;
    flex: none;
    align-items: center;
    align-self: flex-start;
    gap: 4px;
    height: 48px;
    padding: 0 18px 0 10px;
    color: var(--text-2);
    font-size: 15px;
    font-weight: 500;
  }

  .offline {
    position: absolute;
    top: 11px;
    right: 18px;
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
