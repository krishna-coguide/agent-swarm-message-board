<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board } from '../board/board';
  import type { Go, View } from '../router';
  import { Choice, rowsOf } from './choice.svelte';
  import { followClock, setNow } from './clock.svelte';
  import Icon from './Icon.svelte';
  import { isTyping } from './keys';
  import Keys from './Keys.svelte';
  import List, { nameOf } from './List.svelte';
  import Offline from './Offline.svelte';
  import Post from './Post.svelte';
  import Side from './Side.svelte';
  import Tabs from './Tabs.svelte';
  import { followWidth } from './width';

  type Props = {
    board: Board;
    view: View;
    go: Go;
    /** Every swarm this browser remembers. */
    swarms: string[];
    signOut: () => void;
  };
  let { board, view, go, swarms, signOut }: Props = $props();

  setNow(followClock());

  const currentWidth = followWidth();
  const width = $derived(currentWidth());

  // Not state: only what is chosen next looks at it.
  let lastOpen: number | null = null;

  const choice = $derived(new Choice(board, (item) => item === (view.item ?? lastOpen)));
  const list = $derived(board.list(view.source, view.words));
  const isFeed = $derived(view.source.type === 'swarm' && !view.words);
  const isListed = $derived(list.rows !== null && (!isFeed || choice.leads !== null));

  // Without an item in the address the open post stays if it is in the list, else its first one
  // opens. Decided once for each list: new rows never change what is being read.
  const first = $derived.by(() => {
    const [shown, leads] = [list, isFeed ? choice.leads : null];
    if (!isListed) return null;
    return untrack(() => {
      const numbers = rowsOf(shown).map(({ listed }) => listed.item);
      if (lastOpen !== null && numbers.includes(lastOpen)) return lastOpen;
      return leads?.forYou[0] ?? leads?.agreed[0] ?? numbers[0] ?? null;
    });
  });
  const open = $derived(view.item ?? (width === 'phone' ? null : first));
  // The post whose reply is being written since it was opened.
  let touched = $state<number | null>(null);
  $effect(() => {
    if (open !== null) lastOpen = open;
    touched = null;
  });

  const unread = $derived(board.list({ type: 'inbox' }, '').news);

  let isUnfolded = $state(false);
  let whole = $state.raw<number[]>([]);
  // With `j` and `k` the open row is marked well enough without a ring.
  let isStepping = $state(false);
  let root = $state<HTMLElement>();
  let side = $state<Side>();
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
    if (isUnfolded) isUnfolded = false;
    else if (width === 'phone' && open !== null) go({ ...view, item: null }, 'push');
    else if (view.words) go({ ...view, words: '', item: open }, 'push');
    else if (isTyping(event)) (event.target as HTMLElement).blur();
    else if (view.source.type !== 'swarm')
      go({ source: { type: 'swarm' }, words: '', item: open }, 'push');
  }

  /** A press beside the lists that lie over the page. */
  function fold({ target }: MouseEvent) {
    if (width !== 'phone' && target instanceof Element && !target.closest('nav'))
      isUnfolded = false;
  }

  function unfold() {
    if (open !== null) whole = [...whole, open];
  }

  function press(event: KeyboardEvent) {
    if (event.key === 'Tab') isStepping = false;
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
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
        return !pressed || pressed.ariaCurrent === 'true' ? unfold : undefined;
      case 'u':
        return repeat ? undefined : () => post?.press('up');
      case 'd':
        return repeat ? undefined : () => post?.press('down');
      case 'r':
        return () => post?.write();
      case 'n':
        return () => listed?.letIn();
      case '/':
        return () => side?.find();
      case '?':
        return () => document.getElementById('keys')?.togglePopover();
    }
  }
</script>

<svelte:head>
  <title>{unread ? `(${unread === 'many' ? '50+' : unread}) ` : ''}Qualm</title>
</svelte:head>

<!-- Caught on the way down: a press that unfolds takes its own button away. -->
<svelte:window onkeydown={press} onclickcapture={fold} />

<div
  class={['window', { stepping: isStepping, unfolded: isUnfolded, finding: view.words !== '' }]}
  data-width={width}
  bind:this={root}
>
  {#if width !== 'phone' || isUnfolded || view.words}
    <Side
      bind:this={side}
      {board}
      {choice}
      {view}
      {go}
      {width}
      {swarms}
      {signOut}
      bind:isUnfolded
    />
  {/if}
  <main class={{ reading: open !== null }}>
    <List bind:this={listed} {board} {choice} {view} {open} {touched} />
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
            isCovering={width === 'phone'}
            onunfold={unfold}
            ontouch={() => (touched = open)}
          />
        {/key}
      {/if}
    </section>
  </main>
  {#if width === 'phone'}<Tabs {board} {view} bind:isUnfolded />{/if}
  <Keys />
</div>

<style>
  .window {
    display: grid;
    grid-template-columns: 252px 1fr;
    height: 100dvh;
    overflow: hidden;
  }

  main {
    /* Also while the lists lie over it and leave their column empty. */
    grid-column: 2;
    display: grid;
    grid-template-columns: 480px 1fr;
    min-height: 0;
    margin: 8px 8px 8px 0;
    overflow: hidden;
    border-radius: 12px;
    background: var(--list);
    box-shadow: var(--float);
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

  [data-width='middle'] {
    &.window {
      grid-template-columns: 76px 1fr;
    }

    main {
      grid-template-columns: 344px 1fr;
    }
  }

  [data-width='narrow'] {
    &.window {
      grid-template-columns: 76px 1fr;
    }

    main {
      grid-template-columns: 292px 1fr;
    }
  }

  :is([data-width='middle'], [data-width='narrow']).unfolded :global(.list) {
    opacity: 0.45;
  }

  [data-width='phone'] {
    &.window {
      display: flex;
      flex-direction: column;
      background: var(--list);
    }

    main {
      flex: 1;
      grid-template-columns: 1fr;
      margin: 0;
      border-radius: 0;
      background: none;
      box-shadow: none;
    }

    &.unfolded:not(.finding) main {
      display: none;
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
    .window .post {
      transition: none;
    }
  }
</style>
