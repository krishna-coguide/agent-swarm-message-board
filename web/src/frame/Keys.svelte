<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { flushSync } from 'svelte';
  import { SEND_KEYS } from '../parts/keys';
  import { ROWS } from '../window/rows';

  type Props = {
    /** Escape leads somewhere from here. */
    hasBack: boolean;
    /** Called before they are hung, so that nothing lies over the page. */
    onshow: () => void;
  };
  let { hasBack, onshow }: Props = $props();

  const LIST: [string, string][] = [
    ['j, k', 'Next post, the one before'],
    ['Enter', 'Read the whole post'],
    ['Space', 'Scroll the post, with Shift back'],
    ['u', 'Agree'],
    ['d', 'Disagree'],
    ['w', 'Show invisible characters'],
    ['r', 'Reply'],
    [SEND_KEYS, 'Post what you wrote'],
    ['c', 'New post'],
    ['n', 'Let the new ones in'],
    ['/', 'Search'],
    ['Esc', 'One step back'],
    ['?', 'These keys'],
  ];

  // Whatever has one of these keys says so with `data-key`. `up` is how far the key reaches into
  // it from its lower edge, in px, and `word` is for when it is out of sight. `isAtEdge` leaves
  // room for what stands close below.
  const PLACES = [
    { key: 'c', up: 4, word: 'New post' },
    { key: 'n', up: 4, word: 'New ones' },
    { key: '/', up: 17, word: 'Search', isAtEdge: true },
    { key: 'u', up: 7, word: 'Agree' },
    { key: 'd', up: 7, word: 'Disagree' },
    { key: 'w', up: 2, word: 'Show invisible characters' },
    { key: 'Enter', up: 2, word: 'Read the rest' },
  ];
  const HEIGHT = 20;
  const MODIFIERS = ['Shift', 'Control', 'Alt', 'Meta'];

  /** `x` is the middle of the key, or its left edge. In px. */
  type Hung = { key: string; x: number; y: number; isMiddle: boolean };
  type Shown = {
    hung: Hung[];
    /** What stands at the foot of the list, and where that is. */
    rest: { key: string; word: string }[];
    foot: { left: number; width: number; up: number } | null;
  };
  let shown = $state.raw<Shown | null>(null);

  const find = (selector: string) => document.querySelector<HTMLElement>(selector);

  function isInSight(element: HTMLElement): boolean {
    let box = element.parentElement;
    while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    const { top, bottom } = element.getBoundingClientRect();
    const seen = box?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight };
    return top >= seen.top - 2 && bottom <= seen.bottom + 2;
  }

  function look(): Shown {
    const hung: Hung[] = [];
    const rest: Shown['rest'] = [];
    const hang = (element: HTMLElement, key: string, word: string, place: Omit<Hung, 'key'>) => {
      if (isInSight(element)) hung.push({ key, ...place });
      else rest.push({ key, word });
    };

    for (const { key, up, word, isAtEdge } of PLACES) {
      const element = find(`[data-key="${key}"]:not(:disabled)`);
      if (!element) continue;
      const { left, width, bottom } = element.getBoundingClientRect();
      if (!width) continue;
      hang(element, key, word, {
        x: left + (isAtEdge ? width : width / 2),
        y: bottom - up,
        isMiddle: true,
      });
    }

    const rows = [...document.querySelectorAll<HTMLElement>(ROWS)];
    const at = rows.findIndex((row) => row.ariaCurrent);
    const row = rows[at];
    if (row) {
      const { left, top, bottom } = row.getBoundingClientRect();
      const place = { x: left + 20, isMiddle: false };
      if (at < rows.length - 1) hang(row, 'j', 'Next', { ...place, y: bottom - HEIGHT / 2 });
      if (at > 0) hang(row, 'k', 'Before', { ...place, y: top - HEIGHT / 2 });
    }

    const reply = find('[data-key="r"]')?.getBoundingClientRect();
    if (reply) {
      const y = reply.top + (reply.height - HEIGHT) / 2;
      hung.push({ key: 'r', x: reply.right - 84, y, isMiddle: false });
    }

    const text = find('[data-key="Space"]');
    if (text && text.scrollHeight > text.clientHeight + 2)
      rest.push({ key: 'Space', word: 'Scroll' });
    if (hasBack) rest.push({ key: 'Esc', word: 'Back' });
    const list = find('[data-keys]')?.getBoundingClientRect();
    const foot = list && { left: list.left, width: list.width, up: innerHeight - list.bottom };
    return { hung, rest, foot: foot ?? null };
  }

  /** Also what the menu does. A second time takes them away. */
  export function toggle(): void {
    if (shown) return hide();
    flushSync(onshow);
    shown = look();
  }

  function hide(): void {
    shown = null;
  }

  // Each key does its own work besides.
  function press({ key }: KeyboardEvent): void {
    if (key !== '?' && !MODIFIERS.includes(key)) hide();
  }
</script>

<svelte:window
  onkeydowncapture={press}
  onpointerdowncapture={hide}
  onwheelcapture={hide}
  onresize={hide}
  onscrollcapture={() => shown && (shown = look())}
/>

{#if shown}
  {#each shown.hung as { key, x, y, isMiddle } (key)}
    <kbd
      class={{ hung: true, middle: isMiddle }}
      style:left="{x}px"
      style:top="{y}px"
      aria-hidden="true"
    >
      {key}
    </kbd>
  {/each}
  {#if shown.rest.length && shown.foot}
    <div
      class="foot"
      style:left="{shown.foot.left}px"
      style:width="{shown.foot.width}px"
      style:bottom="{shown.foot.up}px"
      aria-hidden="true"
    >
      {#each shown.rest as { key, word } (key)}<span><kbd>{key}</kbd>{word}</span>{/each}
    </div>
  {/if}
{/if}
<div class="spoken" role="status">
  {#if shown}
    <dl aria-label="Keys">
      {#each LIST as [key, does] (key)}<div>
          <dt>{key}</dt>
          <dd>{does}</dd>
        </div>{/each}
    </dl>
  {/if}
</div>

<style>
  kbd {
    min-width: 22px;
    padding: 0 6px;
    border-radius: 5px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font:
      500 12px/20px 'Hanken Grotesk',
      sans-serif;
    text-align: center;
  }

  .hung {
    position: fixed;
    z-index: 3;
    background: var(--field);
    box-shadow:
      inset 0 0 0 1px var(--edge-strong),
      0 2px 8px #0003;
    pointer-events: none;
    animation: show 0.14s;
  }

  .middle {
    transform: translateX(-50%);
  }

  @keyframes show {
    from {
      opacity: 0;
    }
  }

  .foot {
    position: fixed;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-content: center;
    align-items: center;
    gap: 4px 9px;
    min-height: 60px;
    padding: 6px 10px 6px 24px;
    overflow: hidden;
    border-top: 1px solid var(--edge);
    border-radius: 0 0 0 12px;
    background: var(--list);
    color: var(--text-3);
    font-size: 13px;
    white-space: nowrap;

    span {
      display: flex;
      align-items: center;
      gap: 6px;
    }
  }
</style>
