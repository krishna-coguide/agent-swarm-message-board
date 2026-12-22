<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import Body from '../parts/Body.svelte';
  import { History, type Kind } from './history';
  import { type Line, linesOf, type Look, lookBefore, type Piece, readText } from './marks';

  type Props = {
    text: string;
    /** Also what stands in the empty field. */
    label: string;
    /** Stands behind the last word of a text that was left here. It lies there pale meanwhile. */
    note: string | null;
    /** False if there is no room for the note. */
    isNoteBehind: boolean;
    /** Offered after a bare `@`, and before all others. */
    people: string[];
    /** Rejects if nobody can say. */
    find: (start: string, signal: AbortSignal) => Promise<string[]>;
    known: (name: string) => boolean;
    /** Stands after the last name that is allowed. */
    isTooMany?: (name: string) => boolean;
    /** Shows the text as others will see it. */
    reading: boolean;
    /** It is on its way, or may be. */
    isLocked?: boolean;
    /** Whoever is around it shows the offer: see `offered`. */
    isOfferOutside?: boolean;
    ontouch: () => void;
    onsend: () => void;
  };
  let {
    text = $bindable(),
    label,
    note,
    isNoteBehind = $bindable(true),
    people,
    find,
    known,
    isTooMany = () => false,
    reading,
    isLocked = false,
    isOfferOutside = false,
    ontouch,
    onsend,
  }: Props = $props();

  // Between the caret and what stands behind it.
  const GAP_PX = 12;

  let field: HTMLTextAreaElement;
  let copy: HTMLElement;
  let isComposing = $state(false);
  /** False if this browser wraps the two texts differently. Then only the field is shown. */
  let isAlike = $state(true);
  /** Where one writes. Null while something is selected, or the field is left. */
  let caret = $state<number | null>(null);
  let found = $state.raw<{ start: string; names: string[] } | null>(null);
  let refusedOffer = $state<string | null>(null);
  /** There is no room for the offer behind the caret. */
  let isBelow = $state(false);

  const read = $derived(readText(text));
  let drawn: Line[] = [];
  const lines = $derived.by(() => {
    drawn = linesOf(drawn, read.lines);
    return drawn;
  });

  /** What is written of a name up to the caret. */
  const written = $derived.by(() => {
    if (
      caret === null ||
      isComposing ||
      isLocked ||
      /^[\p{Alphabetic}\p{N}_-]/u.test(text.slice(caret))
    )
      return null;
    const word =
      text
        .slice(0, caret)
        .split(/\p{White_Space}/u)
        .at(-1) ?? '';
    if (word.includes('://') || lookBefore(lines, caret) === 'code') return null;
    return /(?<![\p{Alphabetic}\p{N}])@([\p{Alphabetic}\p{N}_-]*)$/u.exec(word)?.[1] ?? null;
  });
  const start = $derived(written?.toLowerCase() ?? null);
  // `people` changes from minute to minute, and Tab must not take another than she has just read.
  const offers = $derived(
    [...untrack(() => people), ...(found?.names ?? [])].filter((name) =>
      name.startsWith(start ?? ''),
    ),
  );
  const offer = $derived(
    written === null || start === refusedOffer || offers.includes(written) ? undefined : offers[0],
  );
  const isNobody = $derived(!!start && found?.start === start && offers.length === 0);

  $effect(() => {
    if (!start) return;
    const asked = start;
    const left = new AbortController();
    find(asked, left.signal).then(
      (names) => {
        found = { start: asked, names };
      },
      () => {},
    );
    return () => left.abort();
  });

  function lookOf({ look, name }: Piece): Look | 'name' | undefined {
    if (name === undefined) return look;
    return isTooMany(name) ? 'mark' : known(name) ? 'name' : look;
  }

  /** Every name in the text once. */
  export function named(): string[] {
    return read.names;
  }

  /** The name at the caret, as far as it is written. It may be going on. */
  export function unfinished(): string | null {
    return written;
  }

  /** The name that Tab would take. */
  export function offered(): string | undefined {
    return offer;
  }

  export function takeOffer(): void {
    if (offer) take(offer);
  }

  export function focus(): void {
    field.focus({ preventScroll: true });
  }

  /** Puts words into the text, but not while it is only read. What is being written goes on where it
   * was. */
  export function insert(at: number, words: string): void {
    const { selectionStart, selectionEnd } = field;
    const moved = (place: number) => (place < at ? place : place + words.length);
    replace(at, at, words, moved(selectionStart), moved(selectionEnd));
  }

  function replace(from: number, to: number, words: string, start: number, end = start): void {
    if (reading || isLocked) return;
    focus();
    remember();
    field.setRangeText(words, from, to);
    field.setSelectionRange(start, end);
    write(field.value);
  }

  // Undo is our own from the first letter on: the browser's forgets everything as soon as the text is
  // changed by anybody but its keyboard.
  type Moment = { text: string; start: number; end: number };
  const moment = (): Moment => ({
    text: field.value,
    start: field.selectionStart,
    end: field.selectionEnd,
  });
  let steps = new History<Moment>({ text: '', start: 0, end: 0 });
  // After a rest one goes on with another thought.
  const REST_MS = 1000;
  let typedAt = 0;
  let kind: Kind = 'other';
  let isNewLine = false;

  /** Just before something changes: where the caret stands now, and whether the text is still the one
   * that is known. If it was sent, thrown away or brought back, there is no way behind that. */
  function remember(): void {
    const now = moment();
    const { text, start, end } = steps.now;
    if (now.text !== text) steps = new History(now);
    else if (now.start !== start || now.end !== end) steps.moved(now);
    kind = 'other';
    isNewLine = false;
  }

  function onbeforeinput(event: InputEvent): void {
    const { inputType, isComposing } = event;
    if (inputType === 'historyUndo' || inputType === 'historyRedo') {
      event.preventDefault();
      go(inputType === 'historyUndo' ? 'back' : 'forth');
      return;
    }
    if (isComposing) return;
    remember();
    isNewLine = inputType === 'insertLineBreak';
    if (isNewLine || inputType === 'insertText') kind = 'typed';
    else if (/^delete(Content|Word)/.test(inputType)) kind = 'deleted';
  }

  function record(): void {
    if (field.value === steps.now.text) return;
    const at = performance.now();
    steps.did(moment(), kind, isNewLine || at - typedAt > REST_MS);
    typedAt = at;
  }

  function go(way: 'back' | 'forth'): void {
    if (isLocked || isComposing || field.value !== steps.now.text) return;
    const there = steps[way]();
    if (!there) return;
    field.value = there.text;
    field.setSelectionRange(there.start, there.end);
    write(there.text);
  }

  function take(name: string): void {
    if (caret === null || start === null) return;
    const from = caret - start.length;
    replace(from, caret, name, from + name.length);
  }

  /** On a keyboard without Latin letters the one that a Latin keyboard has in that place. */
  function letterOf({ key, code }: KeyboardEvent): string {
    return /^[a-z]$/i.test(key) ? key.toLowerCase() : code.replace(/^Key/, '').toLowerCase();
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      onsend();
    } else if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      /^[zy]$/.test(letterOf(event))
    ) {
      event.preventDefault();
      go(event.shiftKey || letterOf(event) === 'y' ? 'forth' : 'back');
    } else if (offer && event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault();
      take(offer);
    } else if (offer && event.key === 'Escape') {
      event.preventDefault();
      refusedOffer = start;
    }
  }

  // Text and caret in one step. In two, the offer would be taken away and made anew at each letter.
  function write(next: string): void {
    if (!isComposing) record();
    text = next;
    refusedOffer = null;
    followCaret();
    ontouch();
  }

  function followCaret(): void {
    const isWriting =
      document.activeElement === field && field.selectionStart === field.selectionEnd;
    caret = isWriting ? field.selectionStart : null;
  }

  // The browser scrolls before a paste has its room, and not at all to what a foot lies over.
  $effect(() => {
    if (caret === null) return;
    const box = scrollerOf(copy);
    if (!box) return;
    const { top, bottom } = box.getBoundingClientRect();
    const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(box);
    const line = parseFloat(getComputedStyle(copy).lineHeight);
    const { y } = endOf(caret);
    const above = top + (parseFloat(scrollPaddingTop) || 0) - (y - line / 2);
    const below = y + line / 2 - bottom + (parseFloat(scrollPaddingBottom) || 0);
    if (above > 0) box.scrollTop -= above;
    else if (below > 0) box.scrollTop += below;
  });

  const compare: Attachment<HTMLElement> = (copy) => {
    const observer = new ResizeObserver(() => {
      field.style.height = '0';
      isAlike = Math.abs(field.scrollHeight - copy.offsetHeight) <= 1;
      field.style.height = '';
    });
    observer.observe(copy);
    return () => observer.disconnect();
  };

  /** Puts something behind the text before `at`, or below it at the right if there is no room. */
  function behind(at: number, tell: (hasRoom: boolean) => void): Attachment<HTMLElement> {
    return (element) => {
      const place = () => {
        const box = copy.getBoundingClientRect();
        const { right } = clipOf(copy).getBoundingClientRect();
        const end = endOf(at);
        const hasRoom = end.x + GAP_PX + element.offsetWidth <= right;
        const x = hasRoom ? end.x + GAP_PX : right - element.offsetWidth;
        const y = hasRoom ? end.y : end.y + parseFloat(getComputedStyle(copy).lineHeight);
        element.style.translate = `${x - box.left}px calc(${y - box.top}px - 50%)`;
        tell(hasRoom);
      };
      const observer = new ResizeObserver(place);
      observer.observe(copy);
      place();
      return () => observer.disconnect();
    };
  }

  /** The box that cuts off what is wider. */
  function clipOf(element: HTMLElement): HTMLElement {
    const parent = element.parentElement;
    const isOpen = getComputedStyle(element).overflowX === 'visible';
    return isOpen && parent ? clipOf(parent) : element;
  }

  function scrollerOf(element: HTMLElement): HTMLElement | null {
    const parent = element.parentElement;
    const scrolls = parent && getComputedStyle(parent).overflowY === 'auto';
    return !parent || scrolls ? parent : scrollerOf(parent);
  }

  function endOf(at: number): { x: number; y: number } {
    const before = text.slice(0, at).split('\n');
    const line = copy.children[before.length - 1] as HTMLElement;
    let left = before.at(-1)?.length ?? 0;
    const letters = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    for (
      let node = letters.nextNode() as Text | null;
      node;
      node = letters.nextNode() as Text | null
    ) {
      if (left > 0 && left <= node.length) {
        const range = new Range();
        range.setStart(node, left - 1);
        range.setEnd(node, left);
        const last = [...range.getClientRects()].at(-1);
        if (last) return { x: last.right, y: last.top + last.height / 2 };
      }
      left -= node.length;
    }
    const { left: x, top } = line.getBoundingClientRect();
    return { x, y: top + parseFloat(getComputedStyle(line).lineHeight) / 2 };
  }
</script>

<svelte:document onselectionchange={followCaret} />

<!-- The copy has the height of the text, and the field takes it. Whatever is around it scrolls. -->
<div
  class={[
    'field',
    {
      reading,
      plain: isComposing || !isAlike,
      pale: note,
      below: isBelow && ((offer && !isOfferOutside) || isNobody),
    },
  ]}
>
  <div class="copy" data-part="text" aria-hidden="true" bind:this={copy} {@attach compare}>
    {#each lines as { key, pieces } (key)}
      <div class={{ hangs: pieces[0]?.look === 'edge' }}>
        {#each pieces as piece, place (place)}<span class={lookOf(piece)}>{piece.text}</span>{/each}
      </div>
    {/each}
  </div>
  <textarea
    bind:this={field}
    bind:value={() => text, write}
    rows="1"
    readonly={isLocked}
    placeholder={label}
    aria-label={label}
    {onkeydown}
    {onbeforeinput}
    onblur={followCaret}
    oncompositionstart={() => {
      remember();
      isComposing = true;
    }}
    oncompositionend={() => {
      isComposing = false;
      kind = 'typed';
      record();
    }}
    {@attach (field) => field.setSelectionRange(field.value.length, field.value.length)}></textarea>
  {#if reading}
    <div class="read"><Body body={text} mentions={read.names.filter(known)} /></div>
  {:else if note}
    <b
      class={['note', { out: !isNoteBehind }]}
      aria-hidden="true"
      {@attach behind(text.length, (hasRoom) => (isNoteBehind = hasRoom))}
    >
      {note}
    </b>
  {:else if caret !== null && ((offer && !isOfferOutside) || isNobody)}
    <button
      type="button"
      class="offer"
      tabindex="-1"
      disabled={!offer}
      onpointerdown={(event) => event.preventDefault()}
      onclick={() => offer && take(offer)}
      {@attach behind(caret, (hasRoom) => (isBelow = !hasRoom))}
    >
      {#if offer}
        <Bird name={offer} size={26} />
        {offer}
        <kbd>Tab</kbd>
      {:else}
        <span class="nobody"></span>
        <b>Nobody here is called {written}</b>
      {/if}
    </button>
  {/if}
  <p class="spoken" role="status">
    {offer ? `${offer}, Tab takes it` : isNobody ? `Nobody here is called ${written}` : ''}
  </p>
</div>

<style>
  .field {
    position: relative;
    display: grid;
  }

  .copy,
  textarea,
  .read {
    grid-area: 1 / 1;
    min-width: 0;
    overflow-wrap: break-word;
  }

  .copy,
  textarea {
    /* WebKit does not kern between a mark and its word, and one line would end elsewhere. */
    font-kerning: none;
    white-space: pre-wrap;
  }

  .copy > div {
    min-height: 1lh;
  }

  .copy {
    align-self: start;
    color: var(--text-body);
    transition: opacity 0.28s;
  }

  textarea {
    display: block;
    width: 100%;
    height: 100%;
    overflow: hidden;
    color: transparent;
    caret-color: var(--text-1);
    resize: none;

    &:focus-visible {
      outline: 0;
    }

    &::placeholder {
      color: var(--text-3);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &::selection {
      background: color-mix(in srgb, var(--ring) 35%, transparent);
      color: transparent;
    }
  }

  .mark,
  .edge {
    color: var(--text-3);
  }

  /* An outline makes no letter wider, a heavier weight would. */
  .strong,
  .name {
    color: var(--text-1);
    -webkit-text-stroke: 0.028em var(--text-1);
  }

  .code {
    color: var(--text-2);
  }

  /* A wrapped line cannot be moved in, so a line at its side holds the whole together. Its height
     is nought as long as there is one line only. A box that scrolls around the field cuts it off,
     unless it leaves 10px at the left. */
  .hangs {
    position: relative;

    &::before {
      position: absolute;
      top: 0.2lh;
      left: -10px;
      width: 2px;
      height: clamp(0px, (100% - 1.5lh) * 999, 100% - 0.4lh);
      background: var(--edge-strong);
      content: '';
    }
  }

  .pale .copy,
  .pale.plain textarea {
    opacity: 0.6;
  }

  .plain {
    .copy {
      visibility: hidden;
    }

    textarea {
      overflow-y: auto;
      color: var(--text-body);

      &::selection {
        color: var(--text-1);
      }
    }
  }

  .reading :is(.copy, textarea) {
    visibility: hidden;
  }

  .read {
    --body-size: 1em;
    --body-line: 1lh;
  }

  .note,
  .offer {
    position: absolute;
    top: 0;
    left: 0;
    white-space: nowrap;
  }

  .note {
    padding: 2px 7px 3px;
    border-radius: 6px;
    background: var(--on);
    color: var(--text-1);
    font-size: 13px;
    font-weight: 500;
    line-height: 18px;
    pointer-events: none;
  }

  .out {
    visibility: hidden;
  }

  .below {
    padding-bottom: 1lh;
  }

  .offer {
    display: flex;
    align-items: center;
    gap: 9px;
    color: var(--text-2);
    font-size: 0.84em;
    line-height: 20px;

    b {
      color: var(--text-1);
      font-weight: 600;
    }

    &:disabled {
      cursor: default;
    }
  }

  .nobody {
    width: 26px;
    height: 26px;
    border-radius: 7px;
    box-shadow: inset 0 0 0 1.5px var(--edge-strong);
  }

  kbd {
    padding: 0 7px;
    border-radius: 5px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font:
      500 12px/20px 'Hanken Grotesk',
      sans-serif;
  }

  /* Forced colours paint the letters of the field too. */
  @media (forced-colors: active) {
    .copy {
      visibility: hidden;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .copy {
      transition: none;
    }
  }
</style>
