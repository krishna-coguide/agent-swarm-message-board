<script lang="ts">
  import { getAbortSignal, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import type { Board } from '../board/board';
  import type { Room } from '../frame/Frame.svelte';
  import Icon from '../parts/Icon.svelte';
  import { isTyping } from '../parts/keys';
  import { addressOf, goTo, newPostIn } from '../router';
  import { type Choice, keyOf, rowsOf } from '../window/choice.svelte';
  import type { Row } from '../wire';
  import { type Around, NOBODY, speakingWith } from './company';
  import Portrait from './Portrait.svelte';
  import { Heard } from './heard.svelte';
  import Said from './Said.svelte';
  import Way from './Way.svelte';

  type Props = {
    board: Board;
    choice: Choice;
    /** Another name is another page: made anew with `{#key}`. */
    name: string;
    room: Room;
  };
  let { board, choice, name, room }: Props = $props();

  const source = $derived({ type: 'author', name } as const);
  const list = $derived(board.list(source, ''));
  const rows = $derived(rowsOf(list));
  const heard = $derived(new Heard(board, getAbortSignal()));
  const isLoaded = $derived(list.rows !== null);
  const isSilent = $derived(isLoaded && rows.length === 0);
  const isPhone = $derived(room.width === 'phone');
  /** Beside an open post the same list stands in another form, with a place of its own. */
  const place = $derived(`page of ${name}`);

  let round = $state(0);
  const isKnown = $derived(isLoaded && room.moving.answer !== null);
  // Taken when both are there and when new ones are let in. Until then nobody comes or goes.
  const around = $derived.by(() => {
    void round;
    return isKnown ? untrack(gather) : null;
  });

  function gather(): Around {
    return {
      talksWith: list.talksWith ?? NOBODY,
      speaking: speakingWith(name, rows, room.moving.answer?.topics ?? []),
      rating: rows[0]?.listed.rating ?? null,
    };
  }

  /** The sentence whose two sides are shown. Whoever comes back finds the one she had opened. */
  let held = $state(untrack(() => choice.lastOpen));
  let isNameSeen = $state(true);
  let page = $state<HTMLElement>();
  let words = $state<HTMLElement>();
  /** On the phone all of the page scrolls, else the sentences alone. */
  const box = $derived(isPhone ? page : words);

  const itemAt = (target: EventTarget | null) =>
    target instanceof Element
      ? Number(target.closest<HTMLElement>('[data-item]')?.dataset.item) || null
      : null;
  const sentences = () => [...(words?.querySelectorAll<HTMLElement>('[data-item]') ?? [])];

  /** The pointer lets go only of what the keyboard does not hold. */
  function letGo(): void {
    held = itemAt(words?.querySelector(':focus-visible') ?? null);
  }

  /** Runs once all of it stands there. Beside the post she can have gone on to another sentence. */
  const atItsPlace: Attachment = (element) => {
    // `box` is not bound yet.
    const scrolling = isPhone ? element.parentElement : element;
    if (!scrolling) return;
    scrolling.scrollTop = untrack(() => choice.places[place]) ?? 0;
    untrack(() => sentences().find((one) => itemAt(one) === held))?.scrollIntoView({
      block: 'nearest',
    });
    let from = scrolling.scrollTop;
    const keep = () => {
      if (scrolling.scrollTop === from) return;
      from = scrolling.scrollTop;
      choice.places[place] = from;
      if (isPhone) held = null;
    };
    scrolling.addEventListener('scroll', keep, { passive: true });
    return () => scrolling.removeEventListener('scroll', keep);
  };

  const opened: Attachment = () => untrack(() => list.opened());

  const goesOn: Attachment = (end) => {
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) list.more();
      },
      { root: box, rootMargin: '600px' },
    );
    watcher.observe(end);
    return () => watcher.disconnect();
  };

  function letIn(): void {
    if (list.waiting === 0) return;
    list.letIn();
    list.opened();
    round += 1;
    choice.places[place] = 0;
    box?.scrollTo(0, 0);
  }

  // As in the window.
  $effect.pre(() => {
    if (choice.pressed !== keyOf({ source, words: '', item: null })) return;
    untrack(letIn);
    choice.pressed = null;
  });

  function step(by: 1 | -1): void {
    const all = sentences();
    const from = all.findIndex((one) => itemAt(one) === held);
    const next = all[from < 0 ? 0 : from + by];
    next?.querySelector<HTMLElement>('h2 a')?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: 'nearest' });
  }

  /** A second press takes it back. Nobody votes on what they said themselves. */
  function vote({ listed }: Row, side: 'up' | 'down'): void {
    if (board.offlineSince !== null || name === board.me) return;
    const { item, votes } = listed;
    void board.ask({ type: 'vote', item, vote: votes.mine === side ? 'none' : side });
  }

  function voteOnHeld(side: 'up' | 'down'): void {
    const row = rows.find(({ listed }) => listed.item === held);
    if (row) vote(row, side);
  }

  /** First it lets go of a sentence, then it leads to the feed. */
  function goBack(): void {
    if (document.querySelector(':popover-open')) return;
    if (rows.every(({ listed }) => listed.item !== held)) {
      goTo(addressOf(board.swarm, { source: { type: 'swarm' }, words: '', item: null }), 'push');
      return;
    }
    words?.querySelector<HTMLElement>(':focus')?.blur();
    held = null;
  }

  function press(event: KeyboardEvent): void {
    if (room.isBehind || event.defaultPrevented || isTyping(event)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const does = actionOf(event);
    if (!does) return;
    event.preventDefault();
    does();
  }

  function actionOf({ key, repeat }: KeyboardEvent): (() => void) | undefined {
    switch (key) {
      case 'j':
      case 'ArrowDown':
        return () => step(1);
      case 'k':
      case 'ArrowUp':
        return () => step(-1);
      case 'u':
        return repeat ? undefined : () => voteOnHeld('up');
      case 'd':
        return repeat ? undefined : () => voteOnHeld('down');
      case 'n':
        return letIn;
      case 'c':
        return () => goTo(newPostIn(board.swarm, null), 'push');
      case 'Escape':
        return goBack;
    }
  }
</script>

<svelte:window onkeydown={press} />

<div class={{ somebody: true, silent: isSilent }} bind:this={page}>
  {#if isPhone}
    <Way
      {board}
      {name}
      isBadly={rows[0]?.listed.rating?.badly ?? false}
      isNamed={!isNameSeen}
      onup={() => page?.scrollTo(0, 0)}
    />
  {/if}
  <div class="wall">
    <Portrait {board} {name} {around} {isPhone} onseen={(isSeen) => (isNameSeen = isSeen)} />
  </div>
  {#if !isSilent}
    <section
      class="words"
      aria-label="What {name} has said"
      bind:this={words}
      onpointermove={({ target, pointerType }) => {
        // Not when the page alone has moved, under the keys.
        if (pointerType === 'mouse') held = itemAt(target) ?? held;
      }}
      onpointerleave={({ pointerType }) => {
        if (pointerType === 'mouse') letGo();
      }}
      onfocusin={({ target }) => (held = itemAt(target) ?? held)}
      onfocusout={letGo}
      {@attach isLoaded && opened}
      {@attach isLoaded && atItsPlace}
    >
      {#if list.waiting && board.offlineSince === null}
        <button type="button" class="fresh" data-key="n" onclick={letIn}>
          <Icon name="send" size={14} />{list.waiting === 'many' ? '200+' : list.waiting} new
        </button>
      {/if}
      {#each rows as row (row.listed.item)}
        <Said
          {board}
          {heard}
          {row}
          {rows}
          href={addressOf(board.swarm, { source, words: '', item: row.listed.item })}
          isHeld={held === row.listed.item}
          {vote}
        />
      {/each}
      {#if list.hasMore}{#key rows.length}<div {@attach goesOn}></div>{/key}{/if}
    </section>
  {/if}
</div>

<style>
  .somebody {
    --wall: clamp(300px, 100% - 700px, 480px);

    position: relative;
    min-height: 0;
    background: var(--sheet);
  }

  .wall {
    position: absolute;
    inset: 0 auto 0 0;
    width: var(--wall);
    overflow: hidden;
    background: var(--list);
    box-shadow: inset -1px 0 var(--edge);
  }

  .silent {
    background: var(--list);

    .wall {
      box-shadow: none;
    }
  }

  .words {
    --side: calc((100% - var(--wall) - 480px) / 2);

    position: absolute;
    z-index: 0;
    inset: 0 0 0 var(--wall);
    overflow: auto;
    padding: 22px max(40px, var(--side)) 60px max(calc(var(--wall) * 0.23), var(--side));
    scrollbar-width: none;
  }

  /* The list ends softly. */
  .somebody:not(.silent)::after {
    position: absolute;
    right: 0;
    bottom: 0;
    left: var(--wall);
    height: 40px;
    background: linear-gradient(to top, var(--sheet), transparent);
    content: '';
    pointer-events: none;
  }

  /* It hangs above the first sentence, so that nothing moves when it comes. */
  .fresh {
    position: sticky;
    z-index: 2;
    /* Counted from inside the padding. */
    top: -16px;
    display: flex;
    gap: 4px;
    align-items: center;
    height: 26px;
    margin: -16px auto -10px;
    padding: 0 10px 0 7px;
    border-radius: 13px;
    background: var(--on);
    color: var(--text-1);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;

    &:hover {
      background: var(--edge-strong);
    }
  }

  :global([data-width='phone']) {
    .somebody {
      overflow: hidden auto;
      scrollbar-width: none;

      &::after {
        display: none;
      }
    }

    .wall {
      position: static;
      width: 100%;
      box-shadow: none;
    }

    .words {
      position: relative;
      inset: auto;
      overflow: visible;
      padding: 0 18px 24px;
    }

    .fresh {
      top: 56px;
      height: 34px;
      margin: 8px auto -42px;
      padding: 0 14px 0 10px;
      border-radius: 17px;
    }
  }
</style>
