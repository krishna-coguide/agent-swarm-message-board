<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { flushSync, tick, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import type { Uploads } from '../board/uploads.svelte';
  import Body from '../parts/Body.svelte';
  import { setUnsentOwner } from '../files/shown';
  import type { Pieces } from '../parts/fileLine';
  import { isForInput, isForRead, isWritingOutside } from '../parts/keys';
  import Enclosure from './Enclosure.svelte';
  import { endOf, placeNear, pointIn, scrollerOf } from './copy';
  import Field from './Field.svelte';
  import { History, type Kind } from './history';
  import { breakAt, type Edit, findUnheard, joinAt, type Piece, readText } from './marks';
  import {
    belowFiles,
    changed,
    enclosed,
    joinPieces,
    type Part,
    partsOf,
    placeAfter,
    placeOf,
    replaced,
    splitPieces,
    type Spot,
    spotAt,
    without,
  } from './pieces';

  /** Those of a text that was sent can only be shown. */
  type Files = Pick<Uploads, 'names' | 'list' | 'shown'> &
    Partial<Pick<Uploads, 'keep' | 'add' | 'append' | 'again' | 'takeOut'>>;
  type Props = {
    /** The one text that is sent. A file is a line in it, and what is drawn here is read from it. */
    text: string;
    /** The files that a line can name. */
    uploads: Files;
    /** Null as long as it has none. */
    swarm: string | null;
    /** From where a file is shown whose bytes this page has not. */
    homeOf?: ((file: string) => string | null) | undefined;
    label: string;
    /** The label, if it is not said. */
    placeholder?: string;
    /** Stands behind the last word of a text that was left here. It lies there pale meanwhile. */
    note: string | null;
    /** False if there is no room for the note. */
    isNoteBehind: boolean;
    /** Offered after a bare `@`, and before all others. */
    people: () => string[];
    /** Rejects if nobody can say. */
    find: (start: string, signal: AbortSignal) => Promise<string[]>;
    known: (name: string) => boolean;
    /** Stands after the last name that is allowed. */
    isTooMany?: (name: string) => boolean;
    /** Shows the text as others will see it. */
    reading: boolean;
    /** It is on its way, or may be. */
    isLocked?: boolean;
    isStuck: boolean;
    /** What is written already goes beside the first picture. */
    isSaidBeside?: boolean;
    /** The files do not lie between the lines, and whatever is dropped goes to the end. */
    isApart?: boolean;
    /** Whoever is around it shows the offer: see `offered`. */
    isOfferOutside?: boolean;
    ontouch: () => void;
    onsend: () => void;
    /** Files were pasted, or dropped at a place in the text: for `enclose`. */
    onfiles: (chosen: File[], at?: number) => void;
  };
  let {
    text = $bindable(),
    uploads,
    swarm,
    homeOf = () => swarm,
    label,
    placeholder = label,
    note,
    isNoteBehind = $bindable(true),
    people,
    find,
    known,
    isTooMany,
    reading,
    isLocked = false,
    isStuck,
    isSaidBeside = false,
    isApart = false,
    isOfferOutside,
    ontouch,
    onsend,
    onfiles,
  }: Props = $props();

  setUnsentOwner(
    () => uploads,
    (file) => homeOf(file),
  );

  let box: HTMLElement | null;
  let fields = $state<(Field | undefined)[]>([]);
  let isComposing = false;

  const files = $derived(uploads.names);
  const pieces = $derived(splitPieces(text, files));
  const parts = $derived(partsOf(pieces));
  const read = $derived(readText(text));
  /** WebKit leaves the caret in a field that is hidden, and she would write there unseen. */
  const isStill = $derived(isLocked || reading);

  /** A selection that goes from one field into another, as places in the text. A field knows only
   * its own. The caret stands at `head`, and was put at `put`: from there the browser goes on. */
  let across = $state.raw<{ anchor: number; head: number; put: number } | null>(null);

  /** The lines of this part, with what the whole text makes of them. */
  function looksOf({ text: own, isWords, start }: Part): Piece[][] {
    if (isWords || !own) return [own ? [{ text: own, look: undefined, name: undefined }] : []];
    const row = text.slice(0, start).split('\n').length - 1;
    return read.lines.slice(row, row + own.split('\n').length);
  }

  /** Every name in the text once. */
  export function named(): string[] {
    return read.names;
  }

  /** Those in the words of a picture, who are not told. */
  export function namedBeside(): string[] {
    return read.beside;
  }

  /** The name at the caret, as far as it is written. It may be going on. */
  export function unfinished(): string | null {
    return fields.map((field) => field?.unfinished() ?? null).find((name) => name !== null) ?? null;
  }

  /** The name that Tab would take. */
  export function offered(): string | undefined {
    return fields.map((field) => field?.offered()).find((name) => name !== undefined);
  }

  export function takeOffer(): void {
    fields.find((field) => field?.offered())?.takeOffer();
  }

  export function focus(): void {
    areas()[current()]?.focus({ preventScroll: true });
  }

  /** Puts words into the text, but not while it is only read: a hidden field takes none. What is
   * being written goes on where it was. */
  export function insert(at: number, words: string): void {
    const spot = spotAt(parts, at);
    const { start } = moment();
    const caret = spotAt(parts, start);
    const isMoved =
      caret.index === spot.index && !caret.isWords && !spot.isWords && caret.offset >= spot.offset;
    const [next] = replaced(pieces, spot, spot, words, files);
    followText();
    put(next, isMoved ? { ...caret, offset: caret.offset + words.length } : caret);
    followText();
  }

  /** So that this one is told. Where the name stands in the text already, only the `@` is missing. */
  export function tell(name: string): void {
    const place = findUnheard(text, [name]);
    if (place && text.startsWith(name, place.start)) insert(place.start, '@');
    else insert(0, `@${name}, `);
  }

  /** Where files go that are still being read, in the text as it was when they were chosen or when the
   * last ones before them came in. */
  let waiting: { text: string; at: number }[] = [];
  /** Where she was when she chose the last ones. */
  let left: Moment | null = null;

  /** One change after the other: before one that is made elsewhere than the last. Two at once look like
   * one large one, and the file would come in behind it. Not with each letter: whoever corrects a word
   * would leave the place in the middle of it. */
  function followText(): void {
    for (const place of waiting) {
      place.at = placeAfter(place.text, text, place.at);
      place.text = text;
    }
  }

  /** Puts files where the caret is, or at a place in the text, and leads to where one goes on. */
  export async function enclose(chosen: readonly File[], at = moment().end): Promise<void> {
    if (reading || isLocked || !uploads.add) return;
    // Until they are ready what she types would be single keys, and vote.
    if (box && !isWritingOutside(box)) focus();
    const into = uploads;
    const mine = { text, at };
    left = moment();
    waiting.push(mine);
    const added = await uploads.add(chosen);
    waiting = waiting.filter((other) => other !== mine);
    // She has gone on meanwhile, out of this text or to another one. The field first: without it
    // `uploads` belongs to a component that is gone, and must not be asked for.
    if (!box || uploads !== into) return into.append?.(added);
    if (!added.length) return;
    const lines = added.map(({ name, isPicture }) => ({ name, words: isPicture ? '' : null }));
    const place = placeAfter(mine.text, text, mine.at);
    const stood = spotAt(parts, place);
    const asked = belowFiles(pieces, stood);
    const now = moment();
    const isStill = text === left?.text && now.start === left.start && now.end === left.end;
    const { length } = text;
    // Or the rest of her word would stand beside the picture.
    const isOutside = isWritingOutside(box);
    const [first, ...others] = lines;
    // Beside a picture there are neither lines nor names that tell somebody, so such a text stays.
    const isWords = !text.includes('\n') && read.names.length === 0 && pieces.files.length === 0;
    const isBeside = isSaidBeside && isWords && first?.words === '';
    const [next, spot]: [Pieces, Spot] = isBeside
      ? [
          { texts: ['', ...lines.map(() => '')], files: [{ ...first, words: text }, ...others] },
          { index: 0, isWords: true, offset: now.start },
        ]
      : enclosed(pieces, asked, lines);
    // They go behind the whole word. Whoever stands right below the pictures goes on below the new one.
    const offset = partsOf(next).find((part) => isIn(asked, part))?.text.length ?? 0;
    const end = placeOf(parts, { ...asked, offset }) - (stood.isWords ? 1 : 0);
    followText();
    const later = waiting.filter((other) => other.at >= place);
    put(next, spot, 'other', false, isOutside);
    followText();
    // Those that were chosen after these, here or further below, stay below them.
    const index = spot.isWords ? spot.index + lines.length : spot.index;
    const below = placeOf(parts, { index, isWords: false, offset: 0 });
    for (const other of later) other.at = Math.max(other.at, below);
    if (isBeside) return;
    // She is led to the last one if it is seen, unless she has gone on meanwhile: some pictures are
    // made anew first.
    if (!isStill || waiting.length > 0 || !areas()[last]?.checkVisibility()) {
      const moved = (caret: number) => (caret > end ? caret + text.length - length : caret);
      select(moved(now.start), moved(now.end), isOutside);
    } else areas()[last]?.closest('figure')?.scrollIntoView({ block: 'nearest' });
    if (isStill) left = moment();
  }

  // The fields stand in the page in the order of the parts.
  const areas = () => [...(box?.querySelectorAll('textarea') ?? [])];
  const copyOf = (area: HTMLElement) => area.previousElementSibling as HTMLElement;

  let last = Infinity;
  /** The field one writes in, or was writing in. The last one at first, and also when a text comes
   * back for which there was only one field left. */
  function current(): number {
    const active = areas().findIndex((area) => area === document.activeElement);
    if (active >= 0) last = parts.length > 1 ? active : Infinity;
    return Math.min(last, parts.length - 1);
  }

  /** The text, and in it the selection. */
  type Moment = { text: string; start: number; end: number };
  function moment(): Moment {
    followSelection();
    if (across) {
      const { anchor, head } = across;
      return { text, start: Math.min(anchor, head), end: Math.max(anchor, head) };
    }
    const [part, area] = [parts[current()], areas()[current()]];
    if (!part || !area) return { text, start: 0, end: 0 };
    const at = (offset: number) => placeOf(parts, { ...part, offset });
    return { text, start: at(area.selectionStart), end: at(area.selectionEnd) };
  }

  /** While she writes outside, it is only where she goes on once she comes back. */
  function select(anchor: number, head: number, isOutside = false): void {
    const [from, to] = [spotAt(parts, anchor), spotAt(parts, head)];
    const isOne = from.index === to.index && from.isWords === to.isWords;
    const area = areas()[parts.findIndex((part) => isIn(to, part))];
    if (!area) return;
    // Firefox and WebKit would take the next press on what stays marked for dragging it.
    for (const other of areas()) if (other !== area) other.setSelectionRange(0, 0);
    across = isOne ? null : { anchor, head, put: head };
    last = areas().indexOf(area);
    if (!isOutside) area.focus({ preventScroll: true });
    const start = isOne ? from.offset : to.offset;
    const isBack = to.offset < start;
    area.setSelectionRange(
      Math.min(start, to.offset),
      Math.max(start, to.offset),
      isBack ? 'backward' : 'forward',
    );
  }

  const isIn = (spot: Pick<Spot, 'index' | 'isWords'>, part: Part) =>
    part.index === spot.index && part.isWords === spot.isWords;

  /** The files follow the text: whatever has a line in it goes with it. */
  function set(next: string): void {
    text = next;
    keepFiles();
    // Another tab has posted it or thrown it away, and another text stands there: no way leads back.
    if (uploads !== filesOfSteps && !text.startsWith(next)) hearOfText();
  }

  function keepFiles(): void {
    uploads.keep?.(pieces.files.map(({ name }) => name));
  }

  // A draft that is opened, brought back or thrown away.
  const lines = $derived(pieces.files.map(({ name }) => name).join('/'));
  $effect(() => {
    void [uploads, lines];
    untrack(keepFiles);
  });

  function put(
    next: Pieces,
    spot: Spot,
    as: Kind = 'other',
    isLine = false,
    isOutside = false,
  ): void {
    if (reading || isLocked) return;
    remember();
    kind = as;
    isNewLine = isLine;
    const place = placeOf(partsOf(next), spot);
    set(joinPieces(next));
    record({ text, start: place, end: place });
    show(place, place, isOutside);
  }

  function show(anchor: number, head: number, isOutside = false): void {
    ontouch();
    flushSync();
    select(anchor, head, isOutside);
  }

  function replaceMarked(words: string, as?: Kind): void {
    const { start, end } = moment();
    const [from, to] = [spotAt(parts, start), spotAt(parts, end)];
    put(...replaced(pieces, from, to, words, files), as);
  }

  function takeOut(index: number): void {
    const name = pieces.files[index]?.name;
    followText();
    put(...without(pieces, index));
    if (name !== undefined) uploads.takeOut?.(name);
  }

  async function again(name: string, chosen: File): Promise<void> {
    // A refused text becomes a draft again with this, and has other uploads then.
    set(text);
    await tick();
    await uploads.again?.(name, chosen);
  }

  /** A field has changed by itself. */
  function typed(part: Part, words: string): void {
    const area = areas()[parts.findIndex((other) => isIn(part, other))];
    const next = changed(pieces, part, words);
    const nextParts = partsOf(next);
    const at = (offset = 0) => placeOf(nextParts, { ...part, offset });
    const now = { start: at(area?.selectionStart), end: at(area?.selectionEnd) };
    const { length } = parts;
    set(joinPieces(next));
    if (!isComposing) record({ text, ...now });
    else if (performance.now() - typedAt < REST_MS) typedAt = performance.now();
    // A line of a file was put in, or a new line became a space.
    if (parts.length !== length || (part.isWords && words.includes('\n'))) show(now.start, now.end);
    else ontouch();
  }

  // Undo is our own from the first letter on: the browser's forgets everything as soon as the text is
  // changed by anybody but its keyboard.
  let steps = new History<Moment>({ text: '', start: 0, end: 0 });
  let filesOfSteps: Files | null = null;
  // After a rest one goes on with another thought.
  const REST_MS = 1000;
  let typedAt = 0;
  let kind: Kind = 'other';
  let isNewLine = false;

  /** The text may be another one than is known. If it came from another tab, that was one step. If it
   * was sent or thrown away, there is no way behind that. */
  function hearOfText(): void {
    const isSame = uploads === filesOfSteps;
    // A refused text that becomes a draft with the first letter has other uploads, and is the same.
    filesOfSteps = uploads;
    if (text === steps.now.text) return;
    across = null;
    const now = moment();
    if (text && steps.now.text && isSame) steps.did(now, 'other');
    else steps = new History(now);
  }

  /** Just before something changes: where the caret stands now. */
  function remember(): void {
    hearOfText();
    const now = moment();
    const { start, end } = steps.now;
    if (now.start !== start || now.end !== end) {
      followText();
      steps.moved(now);
    }
    kind = 'other';
    isNewLine = false;
  }

  function record(now: Moment): void {
    if (now.text === steps.now.text) return;
    const at = performance.now();
    steps.did(now, kind, isNewLine || at - typedAt > REST_MS);
    typedAt = at;
  }

  function go(way: 'back' | 'forth'): void {
    if (isLocked || isComposing) return;
    hearOfText();
    const there = steps[way]();
    if (!there) return;
    set(there.text);
    show(there.start, there.end);
  }

  /** What a key does here that the browser would do otherwise. */
  function editOf(inputType: string): Edit | null {
    const { start, end } = moment();
    if (inputType === 'insertLineBreak') return breakAt(text, start, end);
    return inputType === 'deleteContentBackward' && start === end ? joinAt(text, start) : null;
  }

  function onbeforeinput(event: InputEvent): void {
    const { inputType, isComposing, data } = event;
    if (inputType === 'historyUndo' || inputType === 'historyRedo') {
      event.preventDefault();
      go(inputType === 'historyUndo' ? 'back' : 'forth');
      return;
    }
    if (isComposing) return;
    const isLine = inputType === 'insertLineBreak';
    const edit = parts[current()]?.isWords ? null : editOf(inputType);
    if (edit) {
      event.preventDefault();
      const [from, to] = [spotAt(parts, edit.start), spotAt(parts, edit.end)];
      const as = isLine ? 'typed' : 'deleted';
      put(...replaced(pieces, from, to, edit.words, files), as, isLine);
      return;
    }
    if (across) {
      event.preventDefault();
      replaceMarked(isLine ? '\n' : (data ?? ''), 'typed');
      return;
    }
    remember();
    isNewLine = isLine;
    if (isNewLine || inputType === 'insertText') kind = 'typed';
    else if (/^delete(Content|Word)/.test(inputType)) kind = 'deleted';
  }

  /** On a keyboard without Latin letters the one that a Latin keyboard has in that place. */
  function letterOf({ key, code }: KeyboardEvent): string {
    return /^[a-z]$/i.test(key) ? key.toLowerCase() : code.replace(/^Key/, '').toLowerCase();
  }

  function onkeydown(event: KeyboardEvent): void {
    if (isForInput(event)) return;
    const isCommand = event.ctrlKey || event.metaKey;
    if (across && !event.shiftKey && /^(Arrow|Home|End|Page)/.test(event.key)) {
      if (unmark(event.key, isCommand)) event.preventDefault();
      return;
    }
    const isDone =
      isCommand && !event.altKey
        ? command(letterOf(event), event.shiftKey)
        : step(event.key, event.shiftKey);
    if (isDone) event.preventDefault();
  }

  /** The caret goes to the end of what is marked, and from there a key does what it always does. */
  function unmark(key: string, isCommand: boolean): boolean {
    const { start, end } = moment();
    const isBack = /Up|Left|Home/.test(key);
    const isWhole = isCommand && !/Left|Right/.test(key);
    const [first, last] = isWhole ? [0, text.length] : [start, end];
    const edge = isBack ? first : last;
    select(edge, edge);
    return isWhole || key.startsWith('Arrow');
  }

  function command(letter: string, isShift: boolean): boolean {
    if (letter === 'z' || letter === 'y') {
      go(isShift || letter === 'y' ? 'forth' : 'back');
      return true;
    }
    if (letter !== 'a' || parts.length === 1) return false;
    const [part, area] = [parts[current()], areas()[current()]];
    const isAll = area?.selectionStart === 0 && area.selectionEnd === area.value.length;
    // The words beside a picture first, then everything.
    if (part?.isWords && part.text && !isAll) return false;
    select(0, text.length);
    return true;
  }

  /** From one field into the next. Inside a field all keys are the browser's own. */
  function step(key: string, isShift: boolean): boolean {
    const [part, area] = [parts[current()], areas()[current()]];
    if (!part || area !== document.activeElement || parts.length === 1) return false;
    const { selectionStart: start, selectionEnd: end } = area;
    const { index, isWords, text: own } = part;
    if (across && !isShift) {
      if (key === 'Backspace' || key === 'Delete') {
        replaceMarked('');
        return true;
      }
      return false;
    }
    if (key === 'Enter' && isWords) {
      goTo({ index: index + 1, isWords: false, offset: 0 });
      return true;
    }
    if (start === end && key === 'Backspace' && start === 0) {
      if (isWords ? own : index === 0) return false;
      takeOut(isWords ? index : index - 1);
      return true;
    }
    if (start === end && key === 'Delete' && end === own.length && !isWords) {
      if (index === pieces.files.length) return false;
      takeOut(index);
      return true;
    }
    if (!/^Arrow/.test(key)) return false;
    const isOn = key === 'ArrowDown' || key === 'ArrowRight';
    const isAside = key === 'ArrowLeft' || key === 'ArrowRight';
    if (start !== end && !isShift) return false;
    const at = headOf(area);
    const { x, y } = endOf(copyOf(area), own, at);
    const farthest = isOn ? own.length : 0;
    const isEdge = isAside
      ? at === farthest
      : Math.abs(endOf(copyOf(area), own, farthest).y - y) < 1;
    if (!isEdge) return false;
    const next = isShift
      ? parts.find((other) => !other.isWords && other.index === beyond(part, isOn))
      : parts[current() + (isOn ? 1 : -1)];
    if (!next) return false;
    const there = areas()[parts.indexOf(next)];
    if (!there) return false;
    const nearest = isOn ? 0 : next.text.length;
    const row = endOf(copyOf(there), next.text, nearest).y;
    const offset = isAside ? nearest : placeNear(copyOf(there), next.text, { x, y: row });
    const spot = { ...next, offset };
    if (isShift) selectTo({ ...part, offset: anchorOf(area) }, spot);
    else goTo(spot);
    return true;
  }

  const headOf = (area: HTMLTextAreaElement) =>
    area.selectionDirection === 'backward' ? area.selectionStart : area.selectionEnd;
  const anchorOf = (area: HTMLTextAreaElement) =>
    area.selectionDirection === 'backward' ? area.selectionEnd : area.selectionStart;

  /** The next text beyond a file. A selection that leaves the words of a picture takes all of it. */
  const beyond = ({ index, isWords }: Part, isOn: boolean) =>
    isOn ? index + 1 : isWords ? index : index - 1;

  function goTo(spot: Spot): void {
    const place = placeOf(parts, spot);
    select(place, place);
  }

  /** `from` counts only if nothing is marked yet. */
  function selectTo(from: Spot, to: Spot): void {
    const head = placeOf(parts, to);
    let anchor = across?.anchor ?? placeOf(parts, from);
    if (!across && from.isWords) {
      const isOn = head > anchor;
      const beside = parts.find(
        ({ index, isWords }) => !isWords && index === from.index + (isOn ? 0 : 1),
      );
      if (beside) anchor = placeOf(parts, { ...beside, offset: isOn ? beside.text.length : 0 });
    }
    select(anchor, head);
  }

  /** In the field with the caret the browser goes on marking, and may say so late. */
  function followSelection(): void {
    const [part, area] = [parts[current()], areas()[current()]];
    if (!across || !part || !area || area !== document.activeElement) return;
    const head = placeOf(parts, { ...part, offset: headOf(area) });
    // The caret has gone somewhere without marking anything, by whatever key: nothing is marked any
    // more, or the next letter would take the place of it all.
    if (area.selectionStart === area.selectionEnd && head !== across.put) across = null;
    else if (head !== across.head) across = { ...across, head };
  }

  function oncopy(event: ClipboardEvent): void {
    if (!across) return;
    event.preventDefault();
    const { start, end } = moment();
    event.clipboardData?.setData('text/plain', text.slice(start, end));
    if (event.type === 'cut') replaceMarked('');
  }

  /** Cells of a spreadsheet come as a picture too, and there the words count. */
  const hasOnlyFiles = ({ clipboardData: data }: ClipboardEvent) =>
    !!data?.files.length && !data.getData('text/plain');

  function pasteFiles(event: ClipboardEvent): void {
    event.preventDefault();
    if (!isLocked) onfiles([...(event.clipboardData?.files ?? [])]);
  }

  function onpaste(event: ClipboardEvent): void {
    if (hasOnlyFiles(event)) {
      if (across && !isLocked) replaceMarked('');
      return pasteFiles(event);
    }
    const words = event.clipboardData?.getData('text/plain') ?? '';
    const hasFile = files.length > 0 && words.includes('](<');
    if (!words || parts[current()]?.isWords || (!across && !hasFile)) return;
    event.preventDefault();
    replaceMarked(words.replaceAll(/\r\n?/g, '\n'));
  }

  /** Files for the title or a topic go into the text too. And while she reads, the field is hidden and the
   * page hears it. WebKit leaves the focus in there, and then it is taken already. */
  function onpasteOver(event: ClipboardEvent): void {
    if (!box || event.defaultPrevented || !hasOnlyFiles(event)) return;
    const sheet = box.closest('[data-drop]');
    const isHers = isWritingOutside(box)
      ? sheet?.contains(document.activeElement)
      : reading && isForRead(event, '[data-drop]');
    if (isHers) pasteFiles(event);
  }

  /** Where a file would land that is held over the page: between two lines. */
  let landing = $state.raw<{ place: number; y: number } | null>(null);

  function landingAt(y: number): { place: number; y: number } | null {
    if (!box) return null;
    const { top } = box.getBoundingClientRect();
    const all = areas();
    const between = parts.flatMap((part, index) => {
      const area = all[index];
      if (!area || part.isWords) return [];
      // It is folded, and its own line would reach into the next file.
      if (!part.text && pieces.files.length > 0) {
        const own = area.closest('.parts > *');
        let above = own?.previousElementSibling;
        if (above?.matches('.remarks:empty')) above = above.previousElementSibling;
        // Behind the last one stands only the line itself.
        const below = part.index < pieces.files.length ? own?.nextElementSibling : null;
        const from = above?.getBoundingClientRect().bottom;
        const to = below?.getBoundingClientRect().top;
        const y = ((from ?? to ?? top) + (to ?? from ?? top)) / 2;
        return [{ place: placeOf(parts, { ...part, offset: 0 }), y }];
      }
      let offset = 0;
      return [...copyOf(area).children].flatMap((line, row) => {
        const { length } = part.text.split('\n')[row] ?? '';
        const [from, to] = [offset, offset + length];
        offset = to + 1;
        const { top: above, bottom: below } = line.getBoundingClientRect();
        return [
          { place: placeOf(parts, { ...part, offset: from }), y: above },
          { place: placeOf(parts, { ...part, offset: to }), y: below },
        ];
      });
    });
    const nearest = between.sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
    return nearest ? { ...nearest, y: nearest.y - top } : null;
  }

  const hasFiles = ({ dataTransfer }: DragEvent) => dataTransfer?.types.includes('Files') ?? false;

  function ondragover(event: DragEvent): void {
    if (!hasFiles(event)) return;
    event.preventDefault();
    landing = reading || isLocked || isApart ? null : landingAt(event.clientY);
  }

  function ondrop(event: DragEvent): void {
    if (!hasFiles(event)) return;
    event.preventDefault();
    const { place } = landing ?? {};
    landing = null;
    // While she reads there are no lines to aim between, and it goes where she was writing.
    if (place !== undefined || reading || (isApart && !isLocked))
      onfiles([...(event.dataTransfer?.files ?? [])], place);
  }

  /** Where a press began that may go on into another field. */
  let pressed: Spot | null = null;

  function onpointerdown({ target, pointerType, button, shiftKey }: PointerEvent): void {
    pressed = null;
    // It goes on marking, in `onmousedown`.
    if (shiftKey) return;
    across = null;
    const part = parts[areas().findIndex((area) => area === target)];
    if (part && parts.length > 1 && pointerType === 'mouse' && button === 0)
      pressed = { ...part, offset: -1 };
  }

  /** What stands at this height, which is never the words of a picture. */
  function textAt(y: number): { over: Part; area: HTMLElement } | null {
    const all = parts.flatMap((over, index) => {
      const area = areas()[index];
      return area && !over.isWords ? [{ over, area }] : [];
    });
    return all.find(({ area }) => y < area.getBoundingClientRect().bottom) ?? all.at(-1) ?? null;
  }

  /** With Shift a press marks from the caret to where it is, also in another field. */
  function onmousedown(event: MouseEvent): void {
    const { target, button, shiftKey, clientX: x, clientY: y } = event;
    const [part, area] = [parts[current()], areas()[current()]];
    if (!shiftKey || button !== 0 || !part || !area || area !== document.activeElement) return;
    if (!(target instanceof HTMLTextAreaElement) || (!across && target === area)) return;
    const found = textAt(y);
    if (!found) return;
    event.preventDefault();
    const offset = placeNear(copyOf(found.area), found.over.text, { x, y });
    selectTo({ ...part, offset: anchorOf(area) }, { ...found.over, offset });
  }

  function onpointermove({ clientX: x, clientY: y, buttons }: PointerEvent): void {
    if (!pressed || !(buttons & 1)) return;
    const own = areas()[parts.findIndex((part) => pressed && isIn(pressed, part))];
    if (!own) return;
    if (pressed.offset < 0) pressed.offset = anchorOf(own);
    const found = textAt(y);
    if (!found) return;
    const { over, area } = found;
    const { top, bottom } = own.getBoundingClientRect();
    if (area === own || (pressed.isWords && y >= top && y < bottom)) {
      if (!across) return;
      across = null;
    }
    const offset = placeNear(copyOf(area), over.text, { x, y });
    selectTo(pressed, { ...over, offset });
  }

  /** The empty line she was in when the mouse went down, so that nothing moves away under a press. A
   * finger brings the mouse too, and only with that the focus goes. */
  let held = $state.raw<Part | null>(null);
  const isHeld = (part: Part) => held !== null && isIn(held, part);

  function hold(): void {
    held = parts[areas().findIndex((area) => area === document.activeElement)] ?? null;
  }

  // The click comes after it.
  const release = () => setTimeout(() => (held = null));

  const listen: Attachment<HTMLElement> = (box) => {
    const leaving = new AbortController();
    const { signal } = leaving;
    box.addEventListener('beforeinput', onbeforeinput, { signal });
    box.addEventListener('keydown', onkeydown, { signal });
    box.addEventListener('copy', oncopy, { signal });
    box.addEventListener('cut', oncopy, { signal });
    box.addEventListener('paste', onpaste, { signal });
    box.addEventListener('pointerdown', onpointerdown, { signal });
    box.addEventListener('mousedown', onmousedown, { signal });
    const area = box.closest<HTMLElement>('[data-drop]') ?? box;
    area.addEventListener('dragover', ondragover, { signal });
    area.addEventListener('drop', ondrop, { signal });
    area.addEventListener(
      'dragleave',
      ({ relatedTarget }) => {
        if (!area.contains(relatedTarget as Node | null)) landing = null;
      },
      { signal },
    );
    box.addEventListener(
      'compositionstart',
      () => {
        if (across) replaceMarked('', 'typed');
        remember();
        isComposing = true;
      },
      { signal },
    );
    box.addEventListener(
      'compositionend',
      () => {
        isComposing = false;
        kind = 'typed';
        record(moment());
      },
      { signal },
    );
    return () => leaving.abort();
  };

  // The browser draws a selection only in the field that has the focus.
  $effect(() => {
    if (!across) return;
    const [start = 0, end = 0] = [across.anchor, across.head].sort((a, b) => a - b);
    const marked = new Highlight();
    for (const [index, part] of parts.entries()) {
      const area = areas()[index];
      const [from, to] = [0, part.text.length].map((offset) => placeOf(parts, { ...part, offset }));
      if (!area || from === undefined || to === undefined || to < start || from > end) continue;
      const copy = copyOf(area);
      const first = from < start ? spotAt(parts, start).offset : 0;
      const until = to > end ? spotAt(parts, end).offset : part.text.length;
      const range = new Range();
      range.setStart(...pointIn(copy, part.text, first));
      range.setEnd(...pointIn(copy, part.text, until));
      marked.add(range);
    }
    CSS.highlights.set('across', marked);
    return () => CSS.highlights.delete('across');
  });

  function isMarked(index: number): boolean {
    if (!across) return false;
    const [from, to] = [across.anchor, across.head].map((place) => spotAt(parts, place).index);
    return from !== undefined && to !== undefined && (index - from + 0.5) * (index - to + 0.5) < 0;
  }

  /** She reads from the beginning, and goes on where she wrote. */
  const fromTheTop: Attachment<HTMLElement> = (read) => {
    const box = scrollerOf(read);
    const place = box?.scrollTop ?? 0;
    box?.scrollTo(0, 0);
    return () => box?.scrollTo(0, place);
  };

  const partOf = (index: number, isWords: boolean) =>
    parts.find((part) => part.index === index && part.isWords === isWords);
</script>

<svelte:document onselectionchange={followSelection} onpaste={onpasteOver} />
<svelte:window
  {onpointermove}
  onpointerup={() => (pressed = null)}
  onmousedowncapture={hold}
  onmouseupcapture={release}
/>

<div class={{ text: true, reading }} data-part="text">
  <div class={{ parts: true, across }} bind:this={box} {@attach listen}>
    {#each pieces.texts as own, index (pieces.files[index - 1]?.name ?? '')}
      {const part = $derived(partOf(index, false))}
      {const file = $derived(pieces.files[index - 1])}
      {const isBetween = $derived(file?.words === null && pieces.files[index]?.words === null)}
      {#if file}
        {#snippet words()}
          {const part = $derived(partOf(index - 1, true))}
          {#if part}
            <div class={{ unsaid: !part.text, held: isHeld(part) }}>
              <Field
                text={part.text}
                looks={looksOf(part)}
                label="What {file.name} shows"
                placeholder="What does it show?"
                isPale={note !== null}
                note={null}
                people={() => []}
                find={null}
                known={() => false}
                isLocked={isStill}
                onwrite={(words) => typed(part, words)}
                ontake={() => {}}
                {onsend}
              />
            </div>
          {/if}
        {/snippet}
        {const listed = $derived(uploads.list.find(({ upload }) => upload.name === file.name))}
        {#if listed}
          <Enclosure
            {file}
            upload={listed.upload}
            state={listed.state}
            home={listed.upload.hash && homeOf(listed.upload.hash)}
            isPlaced={swarm !== null}
            goesOn={isBetween}
            isMarked={isMarked(index - 1)}
            {isLocked}
            {isStuck}
            {words}
            takeOut={() => takeOut(index - 1)}
            again={(chosen) => again(file.name, chosen)}
          />
        {/if}
      {/if}
      {#if part}
        <div
          class={{
            // The note needs the whole of the line it stands in.
            empty: !own && pieces.files.length > 0 && !(note && index === pieces.files.length),
            held: isHeld(part),
            between: isBetween,
          }}
        >
          <Field
            bind:this={fields[index]}
            text={own}
            looks={looksOf(part)}
            label={file ? `${label} below ${file.name}` : label}
            placeholder={pieces.files.length ? '' : placeholder}
            isPale={note !== null}
            note={index === pieces.files.length ? note : null}
            bind:isNoteBehind={
              () => isNoteBehind,
              (isBehind) => {
                if (index === pieces.files.length) isNoteBehind = isBehind;
              }
            }
            {people}
            {find}
            {known}
            {isTooMany}
            isLocked={isStill}
            {isOfferOutside}
            onwrite={(words) => typed(part, words)}
            ontake={(from, to, name) => {
              const spot = (offset: number) => ({ index, isWords: false, offset });
              put(...replaced(pieces, spot(from), spot(to), name, files));
            }}
            {onsend}
          />
        </div>
      {/if}
    {/each}
    {#if landing}<span class="landing" style:top="{landing.y}px"></span>{/if}
  </div>
  {#if reading}
    <div class="read" {@attach fromTheTop}>
      <Body body={text} mentions={read.names.filter(known)} {swarm} files={uploads.shown} />
    </div>
  {/if}
</div>

<style>
  .text {
    display: grid;
  }

  .parts,
  .read {
    grid-area: 1 / 1;
    min-width: 0;
  }

  .parts {
    position: relative;
  }

  .landing {
    position: absolute;
    right: 0;
    left: 0;
    height: 2px;
    border-radius: 1px;
    background: var(--text-1);
    pointer-events: none;
    translate: 0 -1px;
  }

  .reading .parts {
    visibility: hidden;
  }

  .read {
    --body-size: 1em;
    --body-line: 1lh;
  }

  /* Nothing is written there yet, so it takes no line of its own until she goes there. */
  .empty:not(:focus-within, .held) {
    height: 14px;
    margin-block: -14px 0;
    overflow: hidden;

    &:first-child {
      margin-block: 0 -14px;
    }
  }

  /* Rows one below the other. */
  .empty.between:not(:focus-within, .held) {
    height: 6px;
    margin-block: -14px -12px;
  }

  /* Nobody asks what a picture shows that is not there, until she goes there. */
  :global(figure:not(:has(.picture))) .unsaid:not(:focus-within, .held) {
    height: var(--unsaid, 0);
    overflow: hidden;
  }

  .across :global {
    textarea::selection {
      background: transparent;
    }

    ::highlight(across) {
      background: color-mix(in srgb, var(--ring) 35%, transparent);
    }
  }
</style>
