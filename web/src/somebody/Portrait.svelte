<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import type { Board } from '../board/board';
  import Bird from '../bird/Bird.svelte';
  import { isTypefaceThere, typefaceOrOther, widthOf } from '../parts/typeface';
  import { rowsOf } from '../window/choice.svelte';
  import Follow from '../window/Follow.svelte';
  import { fullOf } from '../window/full';
  import FullNote from '../window/FullNote.svelte';
  import { type Around, companyOf, NOBODY } from './company';
  import Faces from './Faces.svelte';
  import type { Awaited } from './Somebody.svelte';
  import Facts from './Facts.svelte';
  import { DRAWN_FOR, facesOf, HIS_SIZE, NAME_ROOM } from './places';

  type Props = {
    board: Board;
    name: string;
    /** Null until all of it is known. */
    around: Around | null;
    awaited: Awaited | null;
    isPhone: boolean;
    /** Whether his name can be seen below the way back. */
    onseen: (isSeen: boolean) => void;
  };
  let { board, name, around: known, awaited, isPhone, onseen }: Props = $props();

  // What is measured in another typeface leaves a face out, or puts one over the name. It is not
  // measured again, because nobody comes or goes any more.
  let isMeasurable = $state(isTypefaceThere());
  void typefaceOrOther().then(() => (isMeasurable = true));
  const around = $derived(isMeasurable ? known : null);

  const PHONE_SCALE = 0.76;
  const MOST_NEAR = 7;
  const MOST_BEHIND = 13;
  /** Left free beside the name and beside the line, in px. */
  const [BESIDE_NAME, BESIDE_LINE] = [12, 20];

  const isOwn = $derived(name === board.me);
  const source = $derived({ type: 'author', name } as const);
  let isRefused = $state(false);
  const full = $derived(isRefused ? fullOf(board) : null);
  const isBadly = $derived(!awaited && rowsOf(board.list(source, ''))[0]?.listed.rating?.badly);
  /** Pale it would say that she does not follow him, and that is known only once his swarm has answered. */
  const canFollow = $derived(
    !isOwn && (!awaited || (awaited.silence?.type === 'unreached' && board.following !== null)),
  );
  const talksWith = $derived(around?.talksWith ?? NOBODY);

  let wide = $state(DRAWN_FOR);
  const scale = $derived(isPhone ? PHONE_SCALE : Math.min(1, wide / DRAWN_FOR));
  const company = $derived.by(() => {
    const isLong = widthOf(name, 26, 650) + 2 * BESIDE_NAME > NAME_ROOM * scale;
    return around
      ? companyOf(around, isLong ? MOST_NEAR - 1 : MOST_NEAR, isPhone || isOwn ? 0 : MOST_BEHIND)
      : { near: [], behind: [] };
  });
  const faces = $derived(facesOf(company, scale));
  /** How far the highest of them stands above his tile. */
  const above = $derived(
    Math.max(0, ...faces.map(({ y, size }) => size / 2 - y - (HIS_SIZE / 2) * scale)),
  );

  const words = new Intl.ListFormat('en-GB');
  const listed = (names: readonly string[]) => {
    const rest = talksWith.total - names.length;
    // To herself no number is said: it would be one of friends.
    return rest > 0 ? [...names, isOwn ? 'others' : `${rest} more`] : names;
  };
  const start = $derived(isOwn ? 'You talk with' : 'Talks with');
  /** Up to three are all named, else the first two, or the first alone if the wall is too narrow. */
  const named = $derived.by(() => {
    const { names, total } = talksWith;
    const most = listed(names.slice(0, total > 3 ? 2 : 3));
    const isLong = widthOf(`${start} ${words.format(most)}`, 13, 500) > wide - 2 * BESIDE_LINE;
    return words.formatToParts(isLong ? listed(names.slice(0, 1)) : most);
  });

  const WAY_HEIGHT = 48;
  const watched: Attachment = (element) => {
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (entry) onseen(entry.isIntersecting);
      },
      { rootMargin: `-${WAY_HEIGHT}px 0px 0px` },
    );
    watcher.observe(element);
    return () => watcher.disconnect();
  };
</script>

<header
  class={{ coming: !around }}
  style:--above="{above}px"
  style:--half="{(HIS_SIZE / 2) * scale}px"
  bind:clientWidth={wide}
>
  <Bird {name} size={HIS_SIZE * scale} grey={isBadly} />
  <h1 tabindex="-1" {@attach isPhone && watched}>{name}</h1>
  {#if talksWith.names.length}
    <p aria-hidden="true">
      <span>{`${start} `}</span>
      {#each named as { value }, index (index)}
        {#if talksWith.names.includes(value)}<b>{value}</b>{:else}<span>{value}</span>{/if}
      {/each}
    </p>
    <div class="spoken">
      {start}
      {words.format(listed(company.near))}.
      {#if company.behind.length}
        Speaking in the same topics now: {words.format(company.behind)}.
      {/if}
    </div>
  {/if}
  <div class="facts"><Facts {board} {name} {awaited} /></div>
  {#if isOwn && isBadly}
    <p class="heard">Whoever you name or answer still hears you.</p>
  {/if}
  {#if canFollow}
    <div class="follow">
      <Follow {board} {source} onrefused={(isSo) => (isRefused = isSo)} />
      {#if full}<div class="full" role="status"><FullNote {full} /></div>{/if}
    </div>
  {/if}
  {#if faces.length}
    <div class="faces"><Faces swarm={board.swarm} {faces} /></div>
  {/if}
</header>

<style>
  /* From the highest face down to the button it is one block, in the middle of the wall. */
  header {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    height: fit-content;
    margin: auto 0;
    padding-top: var(--above);
    text-align: center;
    /* The outermost faces end before the line of the wall. What stands below the block is not cut. */
    clip-path: inset(-9px 1px -100vh 0);
  }

  /* A quick answer comes first, and he stands in his place at once. */
  .coming {
    animation: show 0.15s 0.3s both;
  }

  @keyframes show {
    from {
      opacity: 0;
    }
  }

  /* The middle of his tile. */
  .faces {
    position: absolute;
    top: calc(var(--above) + var(--half));
    left: 50%;
  }

  h1,
  p {
    max-width: calc(100% - 40px);
  }

  /* Never cut: the end of a name is what tells two apart. */
  h1 {
    outline: 0;
    margin-top: 10px;
    color: var(--text-1);
    font-size: 26px;
    font-weight: 650;
    letter-spacing: -0.018em;
    line-height: 33px;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }

  /* If even one name is too long for it, only the name gives way. */
  p {
    display: flex;
    margin-top: 6px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  span {
    flex: none;
    white-space: pre;
  }

  b {
    overflow: hidden;
    min-width: 0;
    color: var(--text-2);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .facts {
    max-width: calc(100% - 40px);
    margin-top: 3px;
  }

  /* Below everything else, or all of it would move up. */
  .full {
    position: absolute;
    left: 50%;
    width: max-content;
    max-width: calc(100% - 40px);
    margin-top: 10px;
    translate: -50%;
    color: var(--text-2);
    font-size: 13px;
    line-height: 18px;
  }

  .heard {
    margin-top: 10px;
    color: var(--text-2);
  }

  .follow {
    margin-top: 14px;
  }

  :global([data-width='phone']) {
    header {
      position: relative;
      margin: 0;
      padding: calc(6px + var(--above)) 0 22px;
    }

    .faces {
      top: calc(6px + var(--above) + var(--half));
    }

    .follow {
      display: grid;
      justify-items: center;
      max-width: calc(100% - 40px);
    }

    .follow :global(button) {
      height: 36px;
    }

    /* Here the sentences stand below, and make room for it. */
    .full {
      position: static;
      width: auto;
      max-width: none;
      translate: none;
    }
  }
</style>
