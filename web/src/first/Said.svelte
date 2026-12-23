<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  /** `waiting` has answered since, and is heard once her line is empty, or she asks for it. The line
   * below answers the `addressee`, and somebody else has spoken last. `joined` has just come. */
  export type Note = { type: 'waiting' | 'addressee' | 'joined'; name: string };
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { cubicInOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fade, fly, type TransitionConfig } from 'svelte/transition';
  import type { Board } from '../board/board';
  import Body from '../parts/Body.svelte';
  import { ownFiles } from '../parts/files';
  import Icon from '../parts/Icon.svelte';
  import { addressOf } from '../router';
  import type { Item, Listed } from '../wire';
  import { cutOff } from './cutOff';
  import { type Laid, linkedIn } from './laid';
  import { edgeOf, isOneLine, lettersFor } from './letters';
  import Hidden from './Hidden.svelte';
  import Lies from './Lies.svelte';
  import { spokenIn } from './words';

  type Props = {
    board: Board;
    now: Item | Listed;
    /** What he says, and what he lays there. */
    laid: Laid;
    /** Where his part of the table ends, if what he lays there lies beside it. */
    side: number | null;
    /** Something lies there besides the sentence. */
    isLying: boolean;
    /** Hers has its place. One press opens it. */
    isHidden: boolean;
    /** Hers lies beside it. */
    isShared: boolean;
    /** The birds make room for what lies below the sentence. */
    isGiving: boolean;
    /** Around what everybody looks at. */
    lie: Attachment<HTMLElement>;
    before: Item | undefined;
    /** Of the title of another post, if it is another one than here. */
    topic: string | null;
    /** Of somebody else than who speaks. */
    note: Note | null;
    onhear: () => void;
    /** He has not said anything, and neither has she to him. */
    isUngreeted: boolean;
    /** Somebody else stands up with each sentence. */
    isSeated: boolean;
    /** Only the sentence, because a picture of hers has the room below it. */
    isBrief: boolean;
    /** Of the room. */
    width: number;
    isPhone: boolean;
  };
  let {
    board,
    now,
    laid,
    side,
    isLying,
    isHidden,
    isShared,
    isGiving,
    lie,
    before,
    topic,
    note,
    onhear,
    isUngreeted,
    isSeated,
    isBrief,
    width,
    isPhone,
  }: Props = $props();

  const REST_HEIGHT = 28;

  /** The sentence before gives way to it. */
  const isAlone = $derived(isBrief || isLying || side !== null);
  /** From three on the table keeps its height without the one before, and the sentence its place. On
   * the phone the title of another post does. */
  const isLone = $derived(!before && !isAlone && (isPhone ? 'opening' in now : isSeated));
  const isGreeting = $derived(isUngreeted && note?.type === 'joined');
  const edge = $derived(edgeOf(width));
  const GAP = 24;
  const SHARED = 240;
  const roomFor = (item: Item | Listed) => ({
    width,
    isPhone,
    // On the phone neither is as large as the first sentence.
    isAnswer: item.kind.type === 'comment' || 'opening' in item,
    line: side === null ? undefined : side - edge,
  });
  // Without the marks nobody sees: they would make it look longer.
  const letters = $derived(lettersFor(laid.sentence.replaceAll(/[*_`]/g, ''), roomFor(now)));
  // With more the table would cut off the beaks. On the phone whoever speaks makes room for it.
  const most = $derived.by(() => {
    if (isBrief || side !== null) return 2 * letters.line;
    return isPhone || isLying ? 3 * letters.line : 174;
  });
  const mostCut = $derived(
    isBrief || side !== null || isPhone || isLying ? most : most - REST_HEIGHT,
  );
  let isCut = $state(false);
  const rest = $derived(
    addressOf(board.swarm, { source: { type: 'swarm' }, words: '', item: now.item }),
  );
  /** Of the sentence. */
  let high = $state(0);
  const ONE_LINE = 54;

  ownFiles(
    () => board,
    () => ('mentions' in now ? now : null),
  );

  const lasts = (ms: number) => (prefersReducedMotion.current ? 0 : ms);

  /** From where it stood large to its place in the small line. */
  function shrink(node: HTMLElement, item: Item): TransitionConfig {
    if (isSeated) return appear(node);
    const said = spokenIn(item);
    const { size, line } = lettersFor(said, roomFor(item));
    // On more than one line it cannot become the small one.
    if (!isOneLine(said, roomFor(item))) return fade(node, { delay: 150, duration: lasts(300) });
    const by = size / parseFloat(getComputedStyle(node).fontSize) - 1;
    const high = node.offsetHeight;
    const x = node.offsetLeft - (node.parentElement?.offsetLeft ?? 0);
    const y = high + 4 + line / 2 - (high / 2) * (by + 1);
    return {
      duration: lasts(500),
      easing: cubicInOut,
      css: (_, left) => `
        transform: translate(${-x * left}px, ${y * left}px) scale(${1 + by * left});
        font-weight: ${500 + 100 * left};
        color: color-mix(in srgb, var(--text-1) ${72 + 28 * left}%, var(--ground))`,
    };
  }

  // The one who has spoken sits down with his sentence, and it is there with the next one.
  const appear = (node: HTMLElement) =>
    fade(node, { delay: lasts(200), duration: isSeated ? lasts(250) : 0 });
  const rise = (node: HTMLElement) =>
    isSeated ? appear(node) : fly(node, { y: 14, delay: lasts(150), duration: lasts(300) });
  const sink = (node: HTMLElement): TransitionConfig => ({
    duration: isSeated ? lasts(170) : 0,
    css: (left) => `position: absolute; top: 0; width: ${node.offsetWidth}px; opacity: ${left}`,
  });
</script>

<!-- What was said last is large. When somebody answers it goes up and gets small. -->
<div class="now">
  {#each before && !isAlone ? [before] : [] as item (item.item)}
    <!-- It has been spoken before. -->
    <p class="who before" aria-live="off" out:sink>
      <b in:appear>{item.author}</b>
      <span in:shrink={item}>{spokenIn(item)}</span>
    </p>
  {/each}
</div>
<div class={{ now: true, lone: isLone && !isPhone, aside: side !== null, only: !laid.sentence }}>
  {#each [now] as item (item.item)}
    <!-- It goes with its sentence. -->
    {const about = untrack(() => topic)}
    <div in:rise out:sink>
      <p class={{ who: true, high: isLone && isPhone, greeting: isGreeting }}>
        <span class="names">
          <span class="whose">
            <b>{item.author}</b>{#if about}<span>&nbsp;in <b>#{about}</b></span>{/if}
          </span>
          {#if isHidden && 'mentions' in item}
            <span class="hidden">
              {#if laid.files.length}<Hidden {item} {laid} swarm={board.swarm} />{/if}
              {#if laid.text || isCut}<a href={rest}>Read the rest</a>{/if}
            </span>
          {/if}
          {#if note?.type === 'waiting'}
            <button
              type="button"
              class="note"
              in:fade={{ duration: lasts(300) }}
              onmousedown={(event) => event.preventDefault()}
              onclick={onhear}
            >
              <b>{note.name}</b> has answered
            </button>
          {:else if note?.type === 'addressee'}
            <span class="note">Reply to <b>{note.name}</b></span>
          {:else if note}
            <span class="note" in:fade={{ duration: lasts(300) }}>
              <b>{note.name}</b> has joined
            </span>
          {/if}
        </span>{#if isGreeting}<span class="hello" in:fade={{ duration: lasts(300) }}>
            . Say hello
          </span>{/if}
      </p>
      {#if laid.sentence}
        <!-- A link that is cut off comes into sight with the focus, and goes with it. -->
        <div
          class={{
            words: true,
            alone: (!before || isAlone) && side === null && !isLone,
            brief: isBrief,
            lying: isLying,
          }}
          style:--letter-size="{letters.size}px"
          style:--letter-line="{letters.line}px"
          style:--letter-track="{letters.track}em"
          bind:clientHeight={high}
          onfocusout={({ currentTarget }) => (currentTarget.scrollTop = 0)}
          {@attach cutOff(most, (cut) => (isCut = cut), mostCut)}
        >
          {#if 'mentions' in item && item.kind.type === 'comment'}
            <Body
              body={[laid.sentence, laid.links].filter(Boolean).join('\n\n')}
              mentions={item.mentions}
              files={linkedIn(laid.sentence, item.files)}
              swarm={linkedIn(laid.sentence, item.files).length ? board.swarm : null}
            />
          {:else}
            <div><p>{laid.sentence}</p></div>
          {/if}
        </div>
      {/if}
      {#if isLying && !isHidden && 'mentions' in item}
        <div class="thing" style:left={side && `${side + GAP - edge}px`}>
          <Lies
            {item}
            {laid}
            swarm={board.swarm}
            beside={side && (isShared ? SHARED : width - side - GAP - edge)}
            {isShared}
            taken={laid.sentence ? Math.max(0, high - ONE_LINE) : 0}
            {isGiving}
            {isPhone}
            {isCut}
            {rest}
            {lie}
          />
        </div>
      {/if}
    </div>
  {/each}
</div>
{#if isCut && !isLying}
  <a class="rest" href={rest}>Read the rest<Icon name="unfold" /></a>
{/if}

<style>
  .who {
    display: flex;
    font-size: 15px;
    font-weight: 500;
    line-height: 22px;
    white-space: pre;
  }

  b {
    color: var(--text-1);
    font-weight: 650;
  }

  /* A short name stays whole, and two long ones share the room. Before the note is what is left. */
  .names {
    display: grid;
    flex: auto;
    grid-template-columns: minmax(0, auto) auto 1fr minmax(0, auto);
    min-width: 0;
  }

  /* Before a name gets shorter ". Say hello" goes to a line that nobody sees. */
  .greeting {
    flex-wrap: wrap;
    row-gap: 8px;
    box-sizing: content-box;
    height: 1lh;
    /* Room for the ring of what is pressed there. */
    clip-path: inset(-5px);
  }

  .hello {
    margin: 0 6px 0 -6px;
  }

  /* Where the topic has no room it goes to a line that nobody sees. */
  .whose {
    display: flex;
    flex-wrap: wrap;
    min-width: 0;
    height: 1lh;
    overflow-y: clip;
  }

  .whose > b,
  .before > b,
  .note > b {
    overflow: hidden;
    max-width: 100%;
    text-overflow: ellipsis;
  }

  .hidden {
    display: flex;
    gap: 12px;
    margin-left: 12px;

    :global(:is(a, button)) {
      height: auto;
      color: var(--text-2);
      font-weight: 500;
      text-decoration: none;

      &:hover {
        color: var(--text-1);
      }
    }
  }

  .note {
    display: flex;
    grid-column: 4;
    margin: 0 6px 0 12px;
  }

  .before {
    margin-bottom: 14px;
    padding-right: 6px;

    b {
      flex: none;
      margin-right: 8px;
    }

    /* The large sentence itself, only smaller. */
    span {
      color: color-mix(in srgb, var(--text-1) 72%, var(--ground));
      letter-spacing: -0.03em;
      overflow: hidden;
      text-overflow: ellipsis;
      transform-origin: 0 0;
    }
  }

  .now {
    position: relative;

    /* As high as the line of the one before. */
    &.lone {
      margin-top: 36px;
    }
  }

  /* The sentence stands where it does with the one before above it, and beside it the thing hangs from
   * the edge of the table. */
  .aside {
    height: 112px;
    margin-top: 36px;

    &.only .who {
      padding-top: 39px;
    }

    .thing {
      position: absolute;
      top: -61px;
      /* It may have lain below the sentence, and the table has to get as long as the room first. */
      animation: appear 0.15s 0.25s backwards;
    }
  }

  .words {
    overflow: hidden;
    min-height: 54px;
    margin-top: 1px;
    overflow-wrap: anywhere;

    &.alone {
      margin-top: 4px;
    }

    &.brief {
      margin-top: 0;
    }

    > div > p,
    :global(.markdown > :is(p:first-child, .source)) {
      color: var(--text-1);
      font-family: inherit;
      font-size: var(--letter-size);
      font-weight: 600;
      letter-spacing: var(--letter-track);
      line-height: var(--letter-line);
      text-wrap: wrap;
    }

    /* Here words are only words, whatever becomes of them. */
    :global(.markdown > :is(.undrawn, .written:not(:first-child))) {
      display: none;
    }
  }

  a {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    color: var(--text-1);
    font-weight: 550;
    text-decoration: none;

    &:hover {
      color: var(--text-2);
    }
  }

  :global([data-width='phone']) {
    .who {
      line-height: 21px;
    }

    .before {
      margin-bottom: 9px;
      padding-right: 120px;
    }

    .note {
      margin-right: 0;
    }

    .hello {
      margin: 0;
    }

    /* The row of "Let others in". The line of the one before is inert as it goes. */
    .now:not(:has(.before:not([inert]))) + .now .who:not(.high, :has(.note)) {
      padding-right: 120px;
    }

    /* Two lines. Whose it is stands in the upper one, beside "Let others in" or what stands there for
       it, and where it has no room it goes down to the sentence. */
    .now .high {
      display: flex;
      flex-flow: row-reverse wrap;
      gap: 9px 8px;
      align-content: start;
      height: 51px;

      .names {
        display: contents;
      }

      .whose {
        margin-right: auto;
      }

      /* As wide, or the line would go up and down with it. */
      .note,
      &::before {
        order: -1;
        min-width: 122px;
        height: 21px;
        margin-left: 0;
        text-align: right;
      }

      &:not(:has(.note))::before {
        content: '';
      }
    }

    .words {
      min-height: 37px;
      margin-top: -3px;

      > div > p,
      :global(.markdown > p:first-child) {
        text-wrap: balance;
      }

      &.alone {
        margin-top: 4px;
      }

      &.alone.lying {
        margin-top: 5px;
      }
    }
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .aside .thing {
      animation: none;
    }
  }
</style>
