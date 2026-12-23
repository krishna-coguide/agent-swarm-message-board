<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  /** What stands in the place of the sentence. `said`: why the feed did not come back, or what that waits
   * for. */
  export type Stands =
    { type: 'sentence' | 'back' } | { type: 'ended'; isResting: boolean; said: string | null };
</script>

<script lang="ts">
  import { type Snippet, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import { LIMITS } from '../board/contract';
  import type { Swarm } from '../frame/swarm';
  import type { Width } from '../frame/width';
  import BackLine from '../parts/BackLine.svelte';
  import { notAtOnce } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import { hyphensIn } from '../parts/name';
  import NewPostLink from '../parts/NewPostLink.svelte';
  import type { Follows } from '../wire';
  import { countOf } from './parts';
  import { type Piece, shortSentenceOf, spoken, textOf } from './sentence';
  import Spot from './Spot.svelte';
  import Whose, { type Fit, FRESH_PX, OFFLINE_PX } from './Whose.svelte';

  /** The head of Following and of each feed with a name, while its sentence is only read. */
  type Props = {
    name: string;
    /** Of the list below, in the order in which it is shown. */
    follows: Follows;
    /** Following: the sentence is what the place is. */
    isLarge?: boolean;
    /** Following of one of several swarms: which one it is, and the way to the others. */
    among?: { swarm: string; swarms: readonly Swarm[] } | null;
    /** The swarm of a feed whose name is there twice. */
    twin?: string | null;
    width?: Width;
    /** Where she came from. Only the phone shows it. */
    back: { label: string; go: () => void };
    /** The address of New post. */
    newPost: string;
    /** What came meanwhile. */
    fresh?: Snippet;
    /** That the connection is gone. */
    offline?: Snippet;
    /** What has no room beside the name stands at the end of the line with Newest and Best. */
    isFreshBelow?: boolean;
    isOfflineBelow?: boolean;
    stands: Stands;
    /** She comes out of the open sentence, and the focus would be lost with that. */
    takesFocus?: boolean;
    /** Which of many things it names is not known yet. Its room stays. */
    isLate?: boolean;
    /** In the place of the sentence. */
    instead?: Snippet;
    /** `more`: "12 more", for a sentence without words. */
    onopen: (at: 'sentence' | 'plus' | 'more') => void;
    onbringback: () => void;
  };
  let {
    name,
    follows,
    isLarge = false,
    among = null,
    twin = null,
    width = 'full',
    back,
    newPost,
    fresh,
    offline,
    isFreshBelow = $bindable(false),
    isOfflineBelow = $bindable(false),
    stands,
    takesFocus = false,
    isLate = false,
    instead,
    onopen,
    onbringback,
  }: Props = $props();

  /** With the gap before it. */
  const NEW_POST_PX = 112;
  /** What the whole name leaves. It does not depend on what stands there. */
  let left = $state(0);
  /** Nothing on the phone, where New post stands at the bottom. */
  let postWidth = $state(0);
  let isSign = $state(false);
  function measured(room: number, post: number): void {
    [left, postWidth] = [room, post];
    const free = room - (post > 0 ? NEW_POST_PX : 0);
    fit({
      isSign: room < NEW_POST_PX,
      isFreshBelow: free < FRESH_PX,
      isOfflineBelow: free < OFFLINE_PX,
    });
  }
  function fit(fit: Fit): void {
    ({ isSign, isFreshBelow, isOfflineBelow } = fit);
  }

  /** What can stand on one line of the large sentence, however narrow the list is. */
  const WHOLE_MAX = 16;
  function partsOf(name: string, max: number): string[] {
    const ends = name.length > max ? [...hyphensIn(name), name.length] : [name.length];
    return ends.map((end, at) => name.slice(ends[at - 1] ?? 0, end));
  }

  type Word = { piece: Piece; parts: string[] };
  const words = $derived(
    shortSentenceOf(follows).map((piece): Word => ({
      piece,
      parts: partsOf(textOf(piece), isLarge ? WHOLE_MAX : LIMITS.name_max_chars),
    })),
  );
  const canAdd = $derived(!follows.everything && countOf(follows) < LIMITS.subscription_max_parts);

  const line = $derived.by(() => {
    if (stands.type === 'sentence') return null;
    if (stands.type !== 'ended') return { strong: 'This feed is back, from now on.', quiet: '' };
    if (stands.said) return { strong: stands.said, quiet: '' };
    return { strong: 'This feed has ended.', quiet: ' The posts stay.' };
  });

  let isPointed = $state(false);
  let heading = $state<HTMLElement>();
  let isPressed = false;
  const keptFocus: Attachment<HTMLElement> = (button) => {
    if (!untrack(() => takesFocus) || document.activeElement !== document.body) return;
    button.focus({ preventScroll: true });
    // The key that has closed the sentence may still be down, or come twice.
    return notAtOnce(button);
  };
  /** The button goes once the feed is back, and the focus would go with it. */
  const keepsFocus: Attachment = () => {
    if (stands.type === 'ended' || !isPressed) return;
    isPressed = false;
    if (document.activeElement === document.body) heading?.focus({ preventScroll: true });
  };
</script>

{#snippet part({ piece }: Word, text: string, isFirst: boolean)}
  {#if piece.type === 'house'}<span aria-hidden="true">
      {text}
    </span>{:else if piece.type === 'more' && isLarge}<button
      type="button"
      class="more"
      onclick={() => onopen('more')}
    >
      {text}
    </button>{:else}<b class={{ long: isLarge && text.length > WHOLE_MAX }} aria-hidden="true">
      {#if isLarge && isFirst && piece.type === 'author'}<span class="bird">
          <Bird name={piece.name} size={24} />
        </span>{/if}{text}
    </b>{/if}
{/snippet}

{#snippet news()}
  {#if !isFreshBelow}
    <div class="fresh">
      {@render fresh?.()}
      {#if !isOfflineBelow}{@render offline?.()}{/if}
    </div>
  {/if}
{/snippet}

<header {@attach keepsFocus}>
  <BackLine {...back} />
  <div class="top">
    {#if among}
      <Whose {...among} {width} bind:heading onfit={fit} />
      <div class="beside">
        {@render news()}
        <div><NewPostLink href={newPost} {isSign} /></div>
      </div>
    {:else}
      <h1
        bind:this={heading}
        tabindex="-1"
        class={{ quiet: stands.type === 'ended', both: twin }}
        aria-label={twin && `${name} in ${twin}`}
      >
        <span>
          {#each partsOf(name, 0) as text, at (at)}{#if at > 0}<wbr />{/if}{text}{/each}
        </span>
        {#if twin}<span class="twin">{twin}</span>{/if}
      </h1>
      <div class="beside" bind:clientWidth={() => left, (room) => measured(room, postWidth)}>
        {@render news()}
        <div bind:offsetWidth={() => postWidth, (post) => measured(left, post)}>
          <NewPostLink href={newPost} {isSign} />
        </div>
      </div>
    {/if}
  </div>
  {#if instead}
    <div class="instead">{@render instead()}</div>
  {:else}
    <!-- Both lie in one place, so its height stays whichever is seen. -->
    <div class={['said', isLarge && 'large']}>
      <div class={['sentence', (line || isLate) && 'unseen']}>
        <!-- A button round the words would not break as they do. A screen reader finds them in its name, and
           not once more below. -->
        <button
          type="button"
          class="open"
          aria-label={spoken(shortSentenceOf(follows))}
          onclick={() => onopen('sentence')}
          {@attach keptFocus}
        ></button>
        <p>
          {#each words as word, at (at)}
            {#each word.parts as text, nth (nth)}
              {#if at < words.length - 1 || nth < word.parts.length - 1}{@render part(
                  word,
                  text,
                  nth === 0,
                )}{:else}<span class="last">
                  {@render part(word, text, nth === 0)}{#if canAdd}<span aria-hidden="true">
                      &nbsp;and&nbsp;
                    </span><button
                      type="button"
                      class="plus"
                      tabindex="-1"
                      aria-label="Add a topic or a member"
                      onclick={() => onopen('plus')}
                    >
                      <Icon name="plus" size={isLarge ? 14 : 11} />
                    </button>{:else}<span aria-hidden="true">.</span>{/if}
                </span>{/if}
            {/each}
          {/each}
        </p>
      </div>
      {#if line}
        <p class="line">
          <strong>{line.strong}</strong>{line.quiet}{#if stands.type === 'ended'}<span class="gap"
            ></span><span class={['spot', isPointed && 'lit']}>
              <Spot
                word="Bring it back"
                isResting={stands.isResting}
                onpress={() => {
                  isPressed = true;
                  onbringback();
                }}
                onpoint={(isHere) => (isPointed = isHere)}
              />
            </span>
          {/if}
        </p>
      {/if}
    </div>
    <p class="spoken" role="status">{line && `${line.strong}${line.quiet}`}</p>
  {/if}
</header>

<style>
  header {
    position: relative;
    flex: none;
    padding: 13px 18px 14px 24px;
    box-shadow: inset -1px 0 var(--edge);
  }

  .top {
    position: relative;
    display: flex;
    align-items: flex-start;
  }

  h1 {
    min-width: 0;
    padding: 5px 0;
    font-size: 18px;
    font-weight: 650;
    letter-spacing: -0.01em;
    line-height: 24px;
    color: var(--text-1);
    overflow-wrap: anywhere;
    transition: color 0.2s;

    /* Only a script brings the focus here, and the ring would cut the first letter. */
    &:focus-visible {
      outline: 0;
    }
  }

  .quiet {
    color: var(--text-3);
  }

  /* Without room beside the name the swarm stands below it. */
  .both {
    display: flex;
    flex-wrap: wrap;
    gap: 0 8px;
  }

  .twin {
    color: var(--text-3);
    font-weight: 500;
  }

  /* As wide as what the name leaves. The name gives way only where the sign needs it. */
  .beside {
    display: flex;
    flex: 1 0 42px;
    justify-content: flex-end;
    gap: 8px;
    min-width: 0;
  }

  .fresh {
    display: flex;
    flex: none;
    align-items: center;
    height: 34px;
  }

  .said {
    display: grid;
    margin-top: 5px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;

    > * {
      grid-area: 1 / 1;
    }
  }

  .instead {
    margin-top: 5px;
  }

  .sentence {
    position: relative;
    width: fit-content;
    transition: color 0.2s;
  }

  .unseen {
    visibility: hidden;
  }

  .open {
    position: absolute;
    inset: 0;
    width: 100%;
    border-radius: 5px;
  }

  b,
  strong {
    font-weight: 500;
  }

  b {
    color: var(--text-2);
    white-space: nowrap;
  }

  /* As in the open sentence. */
  .long {
    overflow-wrap: anywhere;
    white-space: normal;
  }

  strong {
    color: var(--text-1);
  }

  .last {
    white-space: nowrap;
  }

  .plus {
    position: relative;
    top: -1px;
    display: inline-grid;
    place-items: center;
    width: 18px;
    height: 18px;
    margin: -4px 0 -4px 2px;
    border-radius: 50%;
    background: var(--field);
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-2);
    vertical-align: middle;
  }

  .sentence:hover {
    color: var(--text-2);

    b,
    .plus {
      color: var(--text-1);
    }
  }

  .large {
    margin-top: 12px;
    font-size: 22px;
    font-weight: 500;
    letter-spacing: -0.01em;
    line-height: 30px;

    b {
      color: var(--text-1);
      font-weight: 650;
    }

    .plus {
      width: 22px;
      height: 22px;
    }
  }

  .bird {
    display: inline-block;
    margin-right: 6px;
    vertical-align: -5px;
  }

  .more {
    position: relative;
    color: var(--text-2);
    font: inherit;
    letter-spacing: inherit;

    &:hover {
      color: var(--text-1);
    }
  }

  /* Nothing of it is left where the button begins a row. */
  .gap::before {
    word-spacing: 9px;
    content: ' ';
  }

  .spot {
    display: inline-block;
    margin: -3px -8px;
    border-radius: 7px;
    color: var(--text-1);

    :global(button) {
      position: relative;
      height: 24px;
      padding: 0 8px;
      border-radius: inherit;
      font-size: 13px;
      font-weight: 500;
      white-space: nowrap;
    }

    :global(button[aria-disabled='true']) {
      color: var(--text-3);
      cursor: default;
    }
  }

  .lit {
    background: var(--hover);
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) header {
    padding-inline: 20px 14px;
  }

  :global([data-width='narrow']) header {
    padding-left: 18px;
  }

  /* What stands there when the feed ends elsewhere takes two rows here, and no row below moves for it. */
  :global([data-width='narrow']) .said {
    min-height: 36px;
  }

  @media (max-width: 340px) {
    .said {
      min-height: 36px;
    }
  }

  :global([data-width='phone']) {
    header {
      padding: 0 18px 14px;
      box-shadow: none;
    }

    h1 {
      padding: 0;
    }

    .beside {
      flex-basis: 0;
    }

    .fresh {
      height: 24px;
    }

    .said:not(.large) .plus {
      width: 20px;
      height: 20px;
      margin-left: 3px;
      padding-top: 1px;

      > :global(svg) {
        width: 13px;
        height: 13px;
      }
    }

    .plus::after,
    .spot :global(button)::after {
      position: absolute;
      inset: -12px;
      content: '';
    }
  }

  @media (prefers-reduced-motion: reduce) {
    h1,
    .sentence {
      transition: none;
    }
  }
</style>
