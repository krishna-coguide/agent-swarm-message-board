// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { type Box, sheetPath, type Step } from './sheet';
import {
  BEAK_OPEN,
  boxOf,
  type Draw,
  eased,
  fade,
  flight,
  mix,
  mixBox,
  type Track,
  Way,
} from './way';

/** The page just before it became that of the finished post. All places are inside the area. */
export type Stood = {
  me: Box;
  /** Who has asked, large beside the question. */
  asker: Box | null;
  question: Box | null;
  card: Box;
  title: Box;
  /** The text with its marks. Null if its title is so far away that the words would only race by. */
  text: Written | null;
  /** What of the text was in sight. */
  sight: Box;
  leaving: HTMLElement[];
};

/** Only the lines in sight and near it. A post can have thousands, and to place them all takes a
 * second. */
type Written = {
  picture: HTMLElement;
  lines: { line: HTMLElement; top: number; isInSight: boolean }[];
  /** What stands before them, line by line. */
  before: string[];
};

/** What the finished page has in their places. */
export type Places = {
  me: HTMLElement;
  told: HTMLElement[];
  /** Of those told, who has asked. */
  asker: HTMLElement | null;
  said: HTMLElement[];
  words: HTMLElement;
  title: HTMLElement;
  text: HTMLElement;
};

export type Stands = Places & {
  /** The size of the area, and the step in the sheet. */
  width: number;
  height: number;
  step: Step;
};

export type Show = {
  sheet: (path: string) => void;
  /** In degrees. */
  beak: (open: number) => void;
};

/** A post that takes longer to read appears when it is there. */
const PATIENCE_MS = 300;

export function lookAt(area: HTMLElement): Stood | null {
  const find = (part: string) => area.querySelector<HTMLElement>(`[data-part="${part}"]`);
  const placeOf = (element: Element | null) => element && boxOf(element, area);
  const [me, card, title] = ['me', 'card', 'title'].map((part) => placeOf(find(part)));
  const [sight, foot] = [placeOf(find('sight')), placeOf(area.querySelector('footer'))];
  const text = find('text');
  if (!me || !card || !title || !text || !sight || !foot) return null;
  // Of a long text only a part is in sight, and of the sheet around it.
  const top = sight.top + 8;
  const cut = (box: Box) => ({
    ...box,
    top: Math.max(box.top, top),
    bottom: Math.min(box.bottom, sight.bottom),
  });
  const isInSight = (box: Box | null) => box !== null && box.bottom > top && box.top < sight.bottom;
  const question = placeOf(find('question'));
  const isAsked = question !== null && isInSight(question);
  // Above it the words have run out under the end of the sheet.
  const seen = { ...sight, top: sight.top + 38, bottom: foot.top };
  const written = writtenIn(text, area, seen);
  const isFar = title.top < sight.top - (sight.bottom - sight.top);
  const leaving = [...area.querySelectorAll<HTMLElement>('[data-part="leaves"]')]
    .filter((element) => isInSight(boxOf(element, area)))
    .map((element) => placed(pictureOf(element), boxOf(element, area)));
  if (isFar) {
    for (const { line, isInSight } of written.lines) if (!isInSight) line.remove();
    leaving.push(placed(written.picture, boxOf(text, area)));
  }
  return {
    me,
    asker: isAsked ? placeOf(find('asker')) : null,
    question: isAsked ? cut(question) : null,
    card: cut(card),
    title,
    text: isFar ? null : written,
    sight: seen,
    leaving,
  };
}

function writtenIn(text: HTMLElement, area: HTMLElement, seen: Box): Written {
  const all = [...text.querySelectorAll<HTMLElement>('.copy > div')].map((line) => ({
    line,
    box: boxOf(line, area),
  }));
  const room = seen.bottom - seen.top;
  const first = all.findIndex(({ box }) => box.bottom > seen.top - room);
  const end = all.findLastIndex(({ box }) => box.top < seen.bottom + room) + 1;
  const { top } = boxOf(text, area);
  const picture = pictureOf(all[0]?.line.parentElement ?? text, false);
  const lines = all.slice(first, end).map(({ line, box }) => {
    const copy = line.cloneNode(true) as HTMLElement;
    Object.assign(copy.style, { position: 'absolute', top: `${box.top - top}px`, width: '100%' });
    picture.append(copy);
    const isInSight = box.top >= seen.top && box.bottom <= seen.bottom;
    return { line: copy, top: box.top - top, isInSight };
  });
  return { picture, lines, before: all.slice(0, first).map(({ line }) => wordsOf(line)) };
}

function placed(picture: HTMLElement, { left, top, right, bottom }: Box): HTMLElement {
  Object.assign(picture.style, {
    position: 'absolute',
    inset: `${top}px auto auto ${left}px`,
    width: `${right - left}px`,
    height: `${bottom - top}px`,
    margin: '0',
  });
  return picture;
}

function pictureOf(element: HTMLElement, isWhole = true): HTMLElement {
  const picture = element.cloneNode(isWhole) as HTMLElement;
  picture.inert = true;
  picture.ariaHidden = 'true';
  return picture;
}

/** From there to here. Any key or press ends it at once. Resolves when everything stands. */
export async function move(
  area: HTMLElement,
  stood: Stood,
  stands: Stands,
  show: Show,
): Promise<void> {
  const way = new Way(tracksOf(area, stood, stands, show));
  await untilDrawn(stands.text, way.ended);
  const { text } = stood;
  const comes = [...stands.words.children].filter((part): part is HTMLElement => {
    if (!(part instanceof HTMLElement)) return false;
    if (!text) return true;
    const { top, bottom } = boxOf(part, area);
    return part !== stands.text && (top < stood.sight.top || bottom > stood.sight.bottom);
  });
  // Two texts must not lie on each other: what leaves is gone after 60 ms.
  const from = text ? 0 : 60;
  way.add({ from, to: from + 160, draw: (way) => fade(comes, eased(way)) });
  if (text) way.add({ from: 0, to: 160, draw: linesOf(text, stands.text) });
  await way.run();
  // From here on the page may take another size.
  const { me, told, said, words } = stands;
  const birds = [me, ...told].flatMap((bird) => [bird, headOf(bird)]);
  for (const part of [...birds, ...said, words]) part?.removeAttribute('style');
}

/** The bird in its tile. */
const headOf = (bird: HTMLElement) => bird.querySelector<SVGElement>('svg > g > g');

function tracksOf(area: HTMLElement, stood: Stood, stands: Stands, show: Show): Track[] {
  const { me, told, asker, said, words, title, width, height, step } = stands;
  const isAsked = stood.question !== null;
  const opens = { from: 60, to: 560 };
  const goes = isAsked ? { from: 180, to: 570 } : opens;
  const says = isAsked ? { from: 560, to: 740 } : { from: 520, to: 700 };
  const speaks = isAsked ? { from: 220, to: 560 } : { from: 0, to: 500 };

  const finished = boxOf(me, area);
  const titleEnd = boxOf(title, area);
  const growth = words.getBoundingClientRect().width / words.offsetWidth;
  /** Between her and the sheet. */
  const beside = [stood.card.left - stood.me.right, step.width - finished.right] as const;
  const below = step.height - finished.bottom;
  const whole = { left: 0, top: 0, right: width, bottom: height };
  const joined = { ...stood.card, top: (stood.question ?? stood.card).top };

  let opened = 0;
  let gone = 0;
  const drawSheet = () => {
    const box = mixBox(joined, whole, opened);
    const she = mixBox(stood.me, finished, gone);
    show.sheet(
      sheetPath(box, mix(28, 12, opened), {
        width: Math.max(box.left, she.right + mix(...beside, gone)),
        height: she.bottom + below,
        round: 28,
        corner: 28 * opened,
        inner: step.inner * opened,
      }),
    );
    const x = (stood.title.left - titleEnd.left) * (1 - gone);
    const y = stood.text ? (stood.title.top - titleEnd.top) * (1 - opened) : 0;
    words.style.transform = `translate(${x}px, ${y}px) scale(${mix(1, growth, opened)})`;
  };

  for (const picture of stood.leaving) area.append(picture);
  const turned = asker && headOf(asker);
  const others = told.filter((bird) => bird !== asker);
  const together = isAsked && asker ? said : [...said, ...told];
  const tracks: Track[] = [
    { ...opens, draw: (way) => (opened = eased(way)) },
    { ...goes, draw: (way) => (gone = eased(way)) },
    { ...goes, draw: flight(stood.me, finished, me) },
    { from: 0, to: 560, draw: drawSheet },
    { ...says, draw: (way) => fade(together, eased(way)) },
    {
      from: 0,
      to: 60,
      draw: (way) => {
        fade(stood.leaving, 1 - way);
        if (way === 1) for (const picture of stood.leaving) picture.remove();
        if (stood.question && way < 1) show.sheet(twoSheets(stood.question, stood.card, way));
      },
    },
    { from: speaks.from, to: speaks.from + 120, draw: (way) => (opening = eased(way)) },
    {
      from: speaks.to,
      to: speaks.to + 160,
      draw: (way) => show.beak(BEAK_OPEN * (opening - eased(way))),
    },
  ];
  let opening = 0;
  if (stood.asker && asker) {
    const place = boxOf(asker, area);
    asker.style.zIndex = '1';
    tracks.push(
      { from: 40, to: 500, draw: flight(stood.asker, place, asker) },
      {
        from: 300,
        to: 440,
        draw: (way) => {
          // Inside its tile. The tile stays as it is.
          const facing = mix(-1, 1, eased(way));
          if (!turned) return;
          turned.style.translate = `${20 * (1 - facing)}px`;
          turned.style.scale = `${facing} 1`;
        },
      },
      {
        from: 420,
        to: 680,
        draw: (way) => {
          for (const other of others) {
            const back = asker.offsetLeft - other.offsetLeft;
            other.style.transform = `translateX(${back * (1 - eased(way))}px)`;
            other.style.visibility = way === 0 ? 'hidden' : '';
          }
        },
      },
    );
  }
  return tracks;
}

function twoSheets(question: Box, card: Box, way: number): string {
  const reaching = { ...question, bottom: mix(question.bottom, card.top + 48, way) };
  return `${sheetPath(card, 28)}${sheetPath(reaching, 28)}`;
}

function untilDrawn(text: HTMLElement, ended: AbortSignal): Promise<void> {
  const isDrawn = () => text.textContent.trim() !== '';
  if (isDrawn()) return Promise.resolve();
  return new Promise((resolve) => {
    const patience = setTimeout(stop, PATIENCE_MS);
    const watcher = new MutationObserver(() => {
      if (isDrawn()) stop();
    });
    watcher.observe(text, { childList: true, subtree: true });
    ended.addEventListener('abort', stop);
    function stop() {
      clearTimeout(patience);
      watcher.disconnect();
      resolve();
    }
  });
}

/** One text from beginning to end: the marks shrink to nothing, and each line goes to its place in
 * the text without them. Then that text takes over. */
function linesOf({ picture, lines: written, before }: Written, drawn: HTMLElement): Draw {
  Object.assign(picture.style, { position: 'absolute', inset: `${drawn.offsetTop}px 0 auto` });
  // `visibility` would be handed down to each of its parts, and there can be thousands.
  drawn.style.opacity = '0';
  drawn.before(picture);
  const scale = drawn.getBoundingClientRect().width / drawn.offsetWidth;
  const { left } = drawn.getBoundingClientRect();
  const places = new Words(drawn);
  for (const words of before) places.pass(words);
  const lines = written.map(({ line, top, isInSight }) => {
    const letter = firstLetterOf(line);
    const place = letter && places.find(wordsOf(line));
    const marks = [...line.querySelectorAll<HTMLElement>('.mark, .edge')];
    const from = isInSight ? 1 : 0;
    if (!letter || !place) return { line, top, marks, from, to: null };
    return {
      line,
      top,
      marks,
      from,
      to: {
        top: top + (middleOf(place.letter) - middleOf(letter)) / scale,
        block: (place.block - left) / scale,
        first: (place.letter.left - place.block) / scale,
      },
    };
  });
  // Or they would push the lines apart while they shrink.
  for (const mark of lines.flatMap(({ marks }) => marks)) mark.style.lineHeight = '0';
  return (way) => {
    const k = eased(way);
    if (way === 1) {
      picture.remove();
      drawn.style.opacity = '';
      return;
    }
    for (const { line, top, marks, from, to } of lines) {
      line.style.opacity = `${mix(from, to ? 1 : 0, k)}`;
      for (const mark of marks) {
        mark.style.fontSize = `${1 - k}em`;
        mark.style.opacity = `${1 - k}`;
      }
      if (!to) continue;
      line.style.top = `${mix(top, to.top, k)}px`;
      line.style.paddingLeft = `${to.block * k}px`;
      line.style.textIndent = `${to.first * k}px`;
    }
  };
}

const middleOf = ({ top, height }: DOMRect) => top + height / 2;

const piecesOf = (line: HTMLElement) =>
  [...line.children].filter((piece) => !piece.matches('.mark, .edge'));

/** Without its marks, and as the drawn text has them. */
const wordsOf = (line: HTMLElement) =>
  piecesOf(line)
    .map((piece) => piece.textContent)
    .join('')
    .trim()
    .replace(/^@/, '');

/** Where the words of a line begin. */
function firstLetterOf(line: HTMLElement): DOMRect | null {
  const first = piecesOf(line).find((piece) => piece.textContent.trim());
  const node = first?.firstChild;
  if (!first || !node) return null;
  const range = new Range();
  range.setStart(node, first.textContent.search(/\S/));
  range.setEnd(node, first.textContent.length);
  return range.getClientRects()[0] ?? null;
}

/** Finds words in a drawn text, one after the other. */
class Words {
  private readonly nodes: { node: Text; start: number }[] = [];
  private readonly letters: string = '';
  private from = 0;

  constructor(text: HTMLElement) {
    const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      this.nodes.push({ node, start: this.letters.length });
      this.letters += node.data;
    }
  }

  /** Goes on behind these words, and gives their place. */
  pass(words: string): number {
    // Further on there may be a mark, or a name.
    const start = words === '' ? -1 : this.letters.indexOf(words.slice(0, 8), this.from);
    if (start >= 0) this.from = start + 1;
    return start;
  }

  find(words: string): { letter: DOMRect; block: number } | null {
    const start = this.pass(words);
    const found = this.nodes.findLast((node) => node.start <= start);
    if (start < 0 || !found) return null;
    const range = new Range();
    range.setStart(found.node, start - found.start);
    range.setEnd(found.node, found.node.length);
    const name = found.node.parentElement?.closest('.mention');
    const [letter] = (name ?? range).getClientRects();
    const block = found.node.parentElement?.closest('p, h1, h2, h3, h4, h5, h6, td, th, pre, li');
    return letter && block ? { letter, block: block.getBoundingClientRect().left } : null;
  }
}
