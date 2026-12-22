// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { MarkedToken, Token } from 'marked';
import { lex, namesInPlain } from '../markdown/lex';

/** `edge` is the mark of a quote or of an item of a list. */
export type Look = 'mark' | 'edge' | 'strong' | 'code';
/** `name` is whom it names. The sign before it belongs to the piece. */
export type Piece = { text: string; look: Look | undefined; name: string | undefined };
export type Line = { key: object; pieces: Piece[] };

type Reading = {
  /** The same letters, line by line, with what markdown makes of them. */
  lines: Piece[][];
  /** Whom it names, each once, whether anybody has the name or not. Code names nobody. */
  names: string[];
  /** Whom the words of a picture name. Nobody is told of it there. */
  beside: string[];
};

export function readText(body: string): Reading {
  const looks = new Array<Look | undefined>(body.length);
  const mentions: Mention[] = [];
  const beside = new Set<string>();
  const places = Array.from({ length: body.length }, (_, place) => place);
  try {
    new Painter(looks, mentions, beside).paint(lex(body), places, undefined);
  } catch {
    // Nested too deep for marked. The letters are there, only without their looks.
  }
  const mentionAt = new Array<Mention | undefined>(body.length);
  for (const mention of mentions) {
    for (const place of mention.places) if (place >= 0) mentionAt[place] = mention;
  }
  let start = 0;
  const lines = body.split('\n').map((text) => {
    const end = start + text.length;
    const pieces = cut(text, looks.slice(start, end), mentionAt.slice(start, end));
    start += text.length + 1;
    return pieces;
  });
  return { lines, names: [...new Set(mentions.map(({ name }) => name))], beside: [...beside] };
}

/** `words` stand in place of what was from `start` to `end`, and the caret behind them. */
export type Edit = { start: number; end: number; words: string };

/** What Enter does in running text: a line that is only broken off would be drawn as one with the
 * next, so two spaces go before the end of it. Null where the browser's own Enter is right. */
export function breakAt(text: string, start: number, end: number): Edit | null {
  const head = text.slice(0, start);
  const lineStart = head.lastIndexOf('\n') + 1;
  const line = head.slice(lineStart);
  // An empty line ends the paragraph, which needs no break then.
  if (!line.trim()) {
    return head.endsWith(`  \n${line}`)
      ? { start: lineStart - 3, end, words: `\n${line}\n` }
      : null;
  }
  return !line.endsWith('  ') && isRunning(head) ? { start, end, words: '  \n' } : null;
}

/** Backspace takes the two spaces along. */
export const joinAt = (text: string, at: number): Edit | null =>
  text.slice(0, at).endsWith('  \n') ? { start: at - 3, end: at, words: '' } : null;

function isRunning(text: string): boolean {
  try {
    return lex(text).at(-1)?.type === 'paragraph';
  } catch {
    return false;
  }
}

/** The first of these people who stands in the text without an `@`, so that nobody tells them of it,
 * and where. */
export function findUnheard(
  text: string,
  people: readonly string[],
): { name: string; start: number; end: number } | null {
  for (const { 0: word, index: start } of text.matchAll(/[\p{L}\p{N}_-]+/gu)) {
    const name = word.toLowerCase();
    const end = start + word.length;
    if (!people.includes(name) || text[start - 1] === '@') continue;
    if (readText(text).names.includes(name)) continue;
    // In code and in a web address an `@` would tell nobody either.
    const signed = `${text.slice(0, start)}@${name}${text.slice(end)}`;
    if (readText(signed).names.includes(name)) return { name, start, end };
  }
  return null;
}

/** The lines as they are drawn next. A line that is changed keeps its key, and those before and
 * after the change stay as they are, so that typing changes letters and takes no element away:
 * Chromium would undo letter by letter after that. */
export function linesOf(old: Line[], next: Piece[][]): Line[] {
  const most = Math.min(old.length, next.length);
  let before = 0;
  while (before < most && isSame(old.at(before), next.at(before))) before += 1;
  let after = 0;
  while (after < most - before && isSame(old.at(-1 - after), next.at(-1 - after))) after += 1;
  const changed = old.slice(before, old.length - after);
  return [
    ...old.slice(0, before),
    ...next
      .slice(before, next.length - after)
      .map((pieces, index) => ({ key: changed[index]?.key ?? {}, pieces })),
    ...old.slice(old.length - after),
  ];
}

const isSame = (line: Line | undefined, pieces: Piece[] = []) =>
  line?.pieces.length === pieces.length &&
  line.pieces.every(({ text, look, name }, index) => {
    const piece = pieces[index];
    return text === piece?.text && look === piece.look && name === piece.name;
  });

/** How the letter before this place looks. */
export function lookBefore(lines: Line[], place: number): Look | undefined {
  let end = 0;
  for (const line of lines) {
    for (const { text, look } of line.pieces) {
      end += text.length;
      if (place <= end) return look;
    }
    end += 1;
  }
  return undefined;
}

function cut(
  text: string,
  looks: (Look | undefined)[],
  mentions: (Mention | undefined)[],
): Piece[] {
  const pieces: Piece[] = [];
  let start = 0;
  for (let end = 1; end <= text.length; end += 1) {
    const goesOn = looks[end] === looks[start] && mentions[end] === mentions[start];
    if (end < text.length && goesOn) continue;
    pieces.push({
      text: text.slice(start, end),
      look: looks[start],
      name: mentions[start]?.name,
    });
    start = end;
  }
  return pieces;
}

/** For each letter of a part its place in the body, or -1 or nothing where it was not found. */
type Places = number[];

type Mention = { name: string; places: Places };

/** What a token has in `raw` and not in the tokens inside it are its marks. */
class Painter {
  constructor(
    private readonly looks: (Look | undefined)[],
    private readonly mentions: Mention[],
    private readonly beside: Set<string>,
  ) {}

  paint(tokens: Token[], places: Places, look: Look | undefined): void {
    let start = 0;
    // What is written without a mark between, so that `@heron\_ops` is one name.
    let plain = { text: '', places: [] as Places };
    for (const token of tokens as MarkedToken[]) {
      const own = places.slice(start, start + token.raw.length);
      start += token.raw.length;
      if (token.type === 'escape' || (token.type === 'text' && !token.tokens)) {
        this.fill(own, look);
        const letters = token.type === 'escape' ? token.text : token.raw;
        plain.text += letters;
        for (const place of own.slice(-letters.length)) plain.places.push(place);
        continue;
      }
      this.paintNames(plain);
      plain = { text: '', places: [] };
      switch (token.type) {
        case 'blockquote':
          this.paintBlock(token.raw, own, token.tokens, look);
          break;
        case 'list': {
          let itemStart = 0;
          for (const item of token.items) {
            const itemEnd = itemStart + item.raw.length;
            this.paintBlock(item.raw, own.slice(itemStart, itemEnd), item.tokens, look);
            itemStart = itemEnd;
          }
          break;
        }
        case 'heading':
        case 'strong':
          this.paintInside(token.raw, own, token.tokens, 'strong');
          break;
        case 'em':
        case 'del':
        case 'link':
          this.paintInside(token.raw, own, token.tokens, look);
          break;
        case 'table': {
          let cellStart = 0;
          for (const { text, tokens } of [token.header, ...token.rows].flat()) {
            const found = token.raw.indexOf(text, cellStart);
            if (found >= 0) cellStart = found + text.length;
            this.paint(tokens, found < 0 ? [] : own.slice(found, cellStart), look);
          }
          break;
        }
        case 'code':
        case 'codespan':
          this.fill(own, 'code');
          break;
        case 'hr':
          this.fill(own, 'mark');
          break;
        case 'paragraph':
        case 'text':
          this.paintLines(token.raw, own, token.tokens ?? [], look);
          break;
        case 'html':
          this.fill(own, look);
          this.paintNames({ text: token.raw, places: own });
          break;
        case 'image':
          this.fill(own, look);
          for (const { name } of namesInPlain(token.text)) this.beside.add(name);
          break;
        default:
          this.fill(own, look);
      }
    }
    this.paintNames(plain);
  }

  private paintNames({ text, places }: { text: string; places: Places }): void {
    for (const { name, start, end } of namesInPlain(text)) {
      this.mentions.push({ name, places: places.slice(start, end) });
    }
  }

  private fill(places: Places, look: Look | undefined): void {
    for (const place of places) if (place >= 0) this.looks[place] = look;
  }

  private paintInside(raw: string, own: Places, tokens: Token[], look: Look | undefined): void {
    const inside = textOf(tokens);
    const start = raw.indexOf(inside);
    if (start >= 0) this.fill(own, 'mark');
    this.paint(tokens, start < 0 ? [] : own.slice(start, start + inside.length), look);
  }

  /** marked takes away the spaces a line begins with, but only in the tokens inside. */
  private paintLines(raw: string, own: Places, tokens: Token[], look: Look | undefined): void {
    let at = 0;
    const places = Array.from(textOf(tokens).split(''), (letter) => {
      while (raw[at] !== letter && /\s/.test(raw[at] ?? '')) at += 1;
      at += 1;
      return own[at - 1] ?? -1;
    });
    this.paint(tokens, places, look);
  }

  /** Inside a quote or an item each line is the end of a line of the raw text. */
  private paintBlock(raw: string, own: Places, tokens: Token[], look: Look | undefined): void {
    const rawLines = raw.split('\n');
    const places: Places = [];
    let rawStart = 0;
    for (const [index, line] of textOf(tokens).split('\n').entries()) {
      const rawLine = rawLines[index] ?? '';
      // marked drops spaces at the end of an item, and makes spaces of a tab at the start of a line.
      const words = line.trimEnd();
      const start = rawStart + rawLine.trimEnd().length - words.length;
      const isFound = rawLine.trimEnd().endsWith(words);
      if (isFound) this.fill(own.slice(rawStart, start), 'edge');
      for (let letter = 0; letter < line.length; letter += 1) {
        places.push(isFound ? (own[start + letter] ?? -1) : -1);
      }
      rawStart += rawLine.length + 1;
      places.push(own[rawStart - 1] ?? -1);
    }
    this.paint(tokens, places, look);
  }
}

const textOf = (tokens: Token[]) => tokens.map(({ raw }) => raw).join('');
