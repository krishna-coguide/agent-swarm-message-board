<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import { LIMITS } from '../board/contract';
  import { letThrough } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import { isForInput } from '../parts/keys';
  import { hyphensIn } from '../parts/name';
  import type { Follows } from '../wire';
  import { optionOf } from './Choosing.svelte';
  import type { Offered } from './offered.svelte';
  import { countOf, isNothing, isSame, plus } from './parts';
  import { beforeNext, partOf, type Piece, sentenceOf, spoken, textOf } from './sentence';
  import type { Shaping } from './shaping.svelte';

  type Props = {
    shaping: Shaping;
    offered: Offered;
    /** The id of the list with the names. */
    list: string;
    /** Escape, with nothing open any more. */
    onleave: () => void;
    /** What the small line says, read aloud when the caret comes here. */
    line: string;
    /** It has become longer than the room that is kept for it. */
    isBeyondRoom: () => boolean;
  };
  let { shaping, offered, list, onleave, line, isBeyondRoom }: Props = $props();

  /** So many letters fit into every list. */
  const WHOLE_MAX = 16;
  /** Straight in the markup Svelte would leave it out. */
  const SPACE = ' ';

  const id = $props.id();
  const { wants, hand, choosing } = $derived(shaping);
  let input = $state<HTMLInputElement>();
  let hasFocus = $state(false);
  /** Only the keys lead the caret to a word. A pointer leaves it where it is. */
  let isByKeys = $state(false);
  /** What a finger or a pen has touched last. A mouse can point, and they cannot. */
  let isTouched = $state(false);

  export function focus(): void {
    input?.focus();
  }

  const adds = $derived(hand?.type === 'adds' ? hand.part : null);
  const leaves = $derived(hand?.type === 'takesOut' ? hand.part : null);
  const typed = $derived(choosing?.typed ?? '');
  const canAdd = $derived(!wants.everything && countOf(wants) < LIMITS.subscription_max_parts);

  type Word = Exclude<Piece, { type: 'house' }>;
  /** `caretAt`: so many of its letters stand before the caret. */
  type NamePiece = { text: string; caretAt: number | null };
  type Token =
    | { type: 'house'; text: string }
    | {
        type: 'word';
        word: Word;
        part: Follows;
        isNew: boolean;
        isLeaving: boolean;
        /** Not all of its name is seen. */
        isCut: boolean;
        pieces: NamePiece[];
        end: string;
      }
    | { type: 'caret'; isBeforeNew?: true };

  const nameOf = (part: Follows) =>
    sentenceOf(part)
      .filter(({ type }) => type !== 'house')
      .map(textOf)
      .join('');

  const letters = $derived(typed.trim().toLowerCase());
  /** The marked name has none of her letters. */
  const isWithout = $derived(adds !== null && !nameOf(adds).includes(letters));
  /** Behind her letters, where they stand in the marked name first. If it has none of them it stands
   * there alone, and hers come back with the next key. Null: she has typed nothing. */
  const caretInNew = $derived.by(() => {
    if (!adds || !letters) return null;
    const name = nameOf(adds);
    return isWithout ? name.length : name.indexOf(letters) + letters.length;
  });

  /** Of an offered name only so many letters are shown: she only points at it, and nothing below may move for
   * that. Once she takes it, it stands there whole. */
  let cut = $state.raw<{ hand: typeof hand; to: number } | null>(null);
  const cutTo = $derived(adds && cut?.hand === hand ? cut.to : null);

  /** Runs again with what it has cut, until the name has room. All of that is before the next picture. */
  $effect(() => {
    if (!adds || !isBeyondRoom()) return;
    const name = nameOf(adds);
    const to = cutTo ?? name.length;
    // Her own letters stay in sight.
    const least = isWithout ? 0 : (caretInNew ?? 0);
    const next = endsIn(name).findLast((end) => end < to && end >= least);
    if (next !== undefined) cut = { hand, to: next };
  });

  /** Where a name can end that has no room: behind one of its parts, or anywhere if it has only one. */
  function endsIn(name: string): number[] {
    const hyphens = hyphensIn(name);
    return hyphens.length > 0 ? [0, ...hyphens] : Array.from(name, (_, at) => at);
  }

  /** The caret stands behind the last word, behind the marked one, or before the one that would come. */
  const tokens = $derived.by((): Token[] => {
    const all: Token[] = [];
    for (const piece of sentenceOf(adds ? plus(wants, adds) : wants)) {
      if (piece.type === 'house') {
        all.push(piece);
        continue;
      }
      const part = partOf(piece, wants);
      const isNew = adds !== null && isSame(part, adds);
      const isLeaving = leaves !== null && isSame(part, leaves);
      if (isNew && caretInNew === null) all.push(...beforeNew(all.pop()));
      const name = textOf(piece);
      const isCut = isNew && cutTo !== null;
      const shown = isCut ? name.slice(0, cutTo) : name;
      const text = isCut ? `${shown}…` : name;
      const inNew = isWithout ? text.length : caretInNew;
      const caret = isNew ? inNew : isLeaving && isByKeys ? name.length : null;
      const pieces = piecesOf(text, hyphensIn(shown), caret);
      all.push({ type: 'word', word: piece, part, isNew, isLeaving, isCut, pieces, end: '' });
    }
    if (choosing && !adds) all.push({ type: 'house', text: beforeNext(wants) });
    if (!adds && !(leaves && isByKeys)) all.push({ type: 'caret' });
    return all.map((token, at) => withComma(token, all[at - 1], all[at + 1]));
  });

  /** It goes with the word before it, or a line could begin with it. */
  function withComma(token: Token, before?: Token, after?: Token): Token {
    const isComma = (one?: Token) => one?.type === 'house' && one.text.startsWith(', ');
    if (token.type === 'word' && isComma(after)) return { ...token, end: ',' };
    if (token.type !== 'house' || before?.type !== 'word' || !isComma(token)) return token;
    return { ...token, text: token.text.slice(1) };
  }

  /** "everything by" comes with the name. */
  function beforeNew(before: Token | undefined): Token[] {
    const caret: Token = { type: 'caret', isBeforeNew: true };
    if (before?.type !== 'house') return [caret];
    const at = before.text.indexOf('everything by ');
    if (at < 0) return [before, caret];
    const [text, rest] = [before.text.slice(0, at), before.text.slice(at)];
    return [{ type: 'house', text }, caret, { type: 'house', text: rest }];
  }

  /** A name stays whole. Only one that may be longer than a line breaks, after a hyphen. */
  function piecesOf(name: string, hyphens: number[], caret: number | null): NamePiece[] {
    const ends = name.length > WHOLE_MAX ? [...hyphens, name.length] : [name.length];
    return ends.map((end, at) => {
      const start = ends[at - 1] ?? 0;
      const isHere = caret !== null && caret > start && caret <= end;
      return { text: name.slice(start, end), caretAt: isHere ? caret - start : null };
    });
  }

  /** What stays on one line with its end. */
  const lastWord = $derived(
    choosing ? tokens.length : tokens.findLastIndex(({ type }) => type === 'word'),
  );
  const ending = $derived(tokens.slice(Math.max(0, lastWord)));
  const canEndingBreak = $derived(
    ending.some((one) => one.type === 'word' && textOf(one.word).length > WHOLE_MAX),
  );
  /** It ends there, and is not to go on. */
  const isWhole = $derived(shaping.isNaming || !canAdd);
  /** Where her feeds stand below it, its place stays free while she names it. It would come back on her way
   * to them, and move them. */
  const hasPlus = $derived(
    canAdd && !choosing && !isNothing(wants) && (!shaping.isNaming || shaping.needsRoom),
  );
  const words = $derived(tokens.flatMap((token) => (token.type === 'word' ? [token] : [])));

  function mark(part: Follows | null, byKeys = false): void {
    isByKeys = byKeys;
    shaping.point(part && { type: 'takesOut', part });
  }

  function oninput(event: Event & { currentTarget: HTMLInputElement }): void {
    const { currentTarget } = event;
    // A letter that is still being composed is left alone.
    const isComposing = event instanceof InputEvent && event.isComposing;
    if (!canAdd && !isComposing) currentTarget.value = '';
    const typed = isComposing ? currentTarget.value : currentTarget.value.trimStart();
    if (!canAdd || (!typed && !choosing)) return;
    shaping.choose(typed);
  }

  function onkeydown(event: KeyboardEvent & { currentTarget: HTMLInputElement }): void {
    if (!isForInput(event)) toEnd(event.currentTarget);
    if (isForInput(event) || event.ctrlKey || event.metaKey || event.altKey) return;
    const does = actionOf(event);
    if (!does) return;
    event.preventDefault();
    does();
  }

  /** The caret that she sees stays behind her letters, whatever has moved the one in the field. */
  function toEnd(field: HTMLInputElement): void {
    const { selectionStart, selectionEnd, value } = field;
    if (selectionStart === selectionEnd) field.setSelectionRange(value.length, value.length);
  }

  function actionOf({ key, repeat }: KeyboardEvent): (() => void) | undefined {
    const by = ({ ArrowDown: 1, ArrowUp: -1 } as const)[key];
    if (by && canAdd)
      return () => {
        if (!choosing) shaping.choose();
        const part = offered.beside(by);
        // Up out of the list nothing is marked any more.
        if (part || by < 0) shaping.point(part && { type: 'adds', part });
      };
    if (key === 'Escape')
      return choosing && (typed || !isNothing(wants)) ? () => shaping.stopChoosing() : onleave;
    if (key === 'Enter') return () => adds && shaping.take(adds);
    // She sees her letters again before one of them goes.
    if (key === 'Backspace' && typed && isWithout) return () => shaping.point(null);
    // Held down it takes her letters, and no word after them.
    if (key === 'Backspace' && !typed) return () => repeat || goBack();
    if (choosing) return undefined;
    if (key === 'ArrowLeft') return () => step(-1);
    return key === 'ArrowRight' ? () => step(1) : undefined;
  }

  /** The first time it marks the last word, the second time it takes that one out. */
  function goBack(): void {
    if (leaves) return shaping.takeOut(leaves);
    if (choosing) shaping.stopChoosing();
    step(-1);
  }

  /** From word to word, only hers. Behind the last one nothing is marked. */
  function step(by: 1 | -1): void {
    const at = leaves ? words.findIndex(({ part }) => isSame(part, leaves)) : words.length;
    const next = Math.max(0, at + by);
    mark(words[next]?.part ?? null, true);
  }

  function onpress(event: MouseEvent): void {
    const isOnWord = (event.target as Element).closest('[data-word]') !== null;
    // The first tap on a word shows what would leave with it, and no keyboard.
    if (!isTouched || !isOnWord) input?.focus();
    if (isTouched && !isOnWord) mark(null);
  }

  function startChoosing(event: MouseEvent): void {
    event.stopPropagation();
    shaping.choose();
    if (!isTouched) input?.focus();
  }
</script>

<svelte:window
  onpointerdown={({ target, pointerType }) => {
    isTouched = pointerType !== 'mouse';
    if (isTouched && leaves && !(target as Element).closest('[data-word]')) mark(null);
  }}
/>

<!-- A keyboard comes to it by the field alone. -->
<div
  role="presentation"
  class={['sentence', { ended: shaping.isEnded, focus: hasFocus || choosing }]}
  inert={shaping.isEnded}
  onclick={onpress}
>
  {#snippet caret(isBeforeNew = false)}
    {#if !shaping.isNaming && !shaping.isEnded}<span class="typed">{adds ? '' : typed}</span><span
        class={['caret', isBeforeNew && 'before']}
      ></span>{/if}
  {/snippet}
  {#snippet name(one: Extract<Token, { type: 'word' }>)}
    <span
      role="presentation"
      class={['word', { new: one.isNew, leaving: one.isLeaving }]}
      data-word
      onclick={() => isTouched && !one.isNew && mark(one.part)}
    >
      {#each one.pieces as piece, at (at)}{#if at > 0}<wbr />{/if}<span
          class={['piece', piece.text.length > WHOLE_MAX && 'long']}
          aria-hidden={one.isCut || undefined}
        >
          {#if at === 0 && one.word.type === 'author'}<span class="bird">
              <Bird name={one.word.name} size={24} />
            </span>{/if}<span>
            {piece.text.slice(0, piece.caretAt ?? undefined)}
          </span>{#if piece.caretAt !== null}{@render caret()}<span>
              {piece.text.slice(piece.caretAt)}
            </span>{/if}{#if at === one.pieces.length - 1}{#if !one.isNew}{@render cross(
                one,
              )}{/if}<span class="end">
              {one.end}
            </span>{/if}
        </span>{/each}{#if one.isCut}<span class="spoken">{textOf(one.word)}{one.end}</span>{/if}
    </span>
  {/snippet}
  {#snippet cross({ word, part, isLeaving }: Extract<Token, { type: 'word' }>)}
    <!-- By finger it comes with the first tap on the word, and can lie under the second. -->
    <button
      type="button"
      tabindex="-1"
      aria-label="Take {textOf(word)} out"
      onmousedown={(event) => event.preventDefault()}
      onpointerenter={({ pointerType }) => pointerType === 'mouse' && mark(part)}
      onpointerleave={({ pointerType }) => pointerType === 'mouse' && mark(null)}
      onclick={(event) => {
        event.stopPropagation();
        shaping.takeOut(part);
      }}
      {@attach isLeaving && untrack(() => isTouched) && letThrough}
    >
      <Icon name="close" size={12} />
    </button>
  {/snippet}
  {#snippet token(one: Token)}
    {#if one.type === 'house'}{one.text}{:else if one.type === 'caret'}{@render caret(
        one.isBeforeNew,
      )}{:else}
      {@render name(one)}{/if}
  {/snippet}
  {#each tokens.slice(0, Math.max(0, lastWord)) as one, at (at)}{@render token(one)}{/each}<span
    class={{ whole: !canEndingBreak }}
  >
    {#each ending as one, at (at)}{@render token(one)}{/each}{#if isWhole}<span
        class={{ over: hasPlus }}
      >
        .
      </span>{/if}{#if hasPlus}<span class="gap">{SPACE}</span><span
        class={['on', isWhole && 'unseen']}
      >
        and&nbsp;<button
          type="button"
          class="plus"
          tabindex="-1"
          aria-label="Add a topic or a member"
          onmousedown={(event) => event.preventDefault()}
          onclick={startChoosing}
        >
          <Icon name="plus" size={14} />
        </button>
      </span>{/if}
  </span>
  <input
    bind:this={input}
    value={typed}
    role="combobox"
    aria-label="What you want to hear about"
    aria-autocomplete="list"
    aria-expanded={choosing !== null}
    aria-controls={choosing ? list : undefined}
    aria-activedescendant={choosing && adds ? optionOf(list, adds) : undefined}
    aria-describedby="{id}-whole"
    autocapitalize="none"
    autocomplete="off"
    spellcheck="false"
    {oninput}
    {onkeydown}
    onfocus={() => (hasFocus = true)}
    onblur={() => {
      hasFocus = false;
      if (leaves) mark(null);
    }}
  />
  <span id="{id}-whole" hidden>{spoken(sentenceOf(wants))} {line}</span>
</div>

<style>
  .sentence {
    position: relative;
    color: var(--text-3);
    font-size: 22px;
    line-height: 30px;
    font-weight: 500;
    letter-spacing: -0.01em;
    cursor: text;
  }

  .whole,
  .piece:not(.long) {
    white-space: nowrap;
  }

  /* Or WebKit breaks it at the caret all the same. */
  .whole {
    display: inline-block;
  }

  .long {
    overflow-wrap: anywhere;
  }

  /* The cross stands at its end. */
  .piece {
    position: relative;
  }

  .word {
    color: var(--text-1);
    font-weight: 650;
    transition: color 0.2s;
  }

  .end {
    color: var(--text-3);
    font-weight: 500;
  }

  .new,
  .leaving,
  .ended .word {
    color: var(--text-3);
  }

  .ended :is(.bird, .plus) {
    opacity: 0.4;
  }

  .new {
    font-weight: 500;
  }

  .bird {
    display: inline-block;
    margin-right: 6px;
    vertical-align: -5px;
  }

  .typed {
    color: var(--text-2);
    font-weight: 500;
    white-space: pre-wrap;
  }

  .unseen {
    visibility: hidden;
  }

  /* What stands behind it does not move for it. */
  .over {
    position: absolute;
  }

  /* The caret has room there, whether it stands there or not. A line that breaks here keeps none of it. */
  .gap {
    word-spacing: 3px;
  }

  .on {
    white-space: nowrap;
  }

  /* It takes no room, or every step from word to word would move the ones behind it. */
  .caret {
    display: inline-block;
    width: 2px;
    height: 25px;
    margin-right: -3px;
    margin-left: 1px;
    vertical-align: -5px;

    .focus & {
      background: var(--text-1);
      animation: blink 1.1s steps(1) infinite;
    }
  }

  .before {
    margin-right: 2px;
  }

  @keyframes blink {
    55% {
      opacity: 0;
    }
  }

  button {
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--field);
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-2);

    /* What a hand can hit. */
    &::after {
      position: absolute;
      inset: -4px;
      content: '';
    }

    &:hover {
      color: var(--text-1);
    }
  }

  .plus {
    position: relative;
    top: -1px;
    display: inline-grid;
    width: 22px;
    height: 22px;
    margin-left: 2px;
    vertical-align: middle;
  }

  .word button {
    position: absolute;
    top: -10px;
    right: -16px;
    z-index: 1;
    width: 20px;
    height: 20px;
    visibility: hidden;
  }

  .word:hover button,
  .leaving button {
    visibility: visible;
  }

  .leaving button {
    color: var(--text-1);
  }

  @media (pointer: coarse) {
    .word button {
      top: -15px;
      right: -18px;
      width: 26px;
      height: 26px;
    }

    button::after {
      inset: -9px;
    }

    .plus::after {
      inset: -11px;
    }
  }

  /* It stays in one place while the caret goes through the sentence, or a letter that is still being
     composed would lose its field. */
  input {
    position: absolute;
    bottom: 0;
    left: 0;
    width: 100%;
    height: 30px;
    padding: 0;
    border: 0;
    opacity: 0;
    font-size: 22px;
    pointer-events: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .word {
      transition: none;
    }

    .focus .caret {
      animation: none;
    }
  }
</style>
