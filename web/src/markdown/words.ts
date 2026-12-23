// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { canTurn, MAX_EVEN, MAX_EVEN_FORMULAS } from './bounds';
import { unturned } from './hidden';
import type { Block, Inline } from './tree';

/** Stands where a block, an item or a row ends, as in an `opening`. After a colon a space does. */
const END = ' · ';

export const wordsOf = (blocks: Block[]) => joined(blocks.map(inBlock));

/** As a row draws them: the sign between two blocks never begins a line. */
export const drawnWords = (words: string) => unturned(words).replaceAll(END, '\u00a0· ');

const joined = (parts: string[]) =>
  parts.map(onOneLine).filter(Boolean).join(END).replaceAll(`:${END}`, ': ');

export const onOneLine = (text: string) => text.replace(/[\s\p{Cc}]+/gu, ' ').trim();

function inBlock(block: Block): string {
  switch (block.kind) {
    case 'paragraph':
    case 'line':
    case 'written':
    case 'heading':
      return inLine(block.children);
    case 'pictures':
      return block.pictures.map(({ description }) => description).join(' ');
    case 'list':
      return wordsOf(block.items.flat());
    case 'numbered':
      return wordsOf(block.items.flatMap(({ children }) => children));
    case 'files':
      return block.files.map(({ name, sentence }) => sentence || name).join(' ');
    case 'quote':
      return wordsOf(block.children);
    case 'table':
      return joined(
        [block.head, ...block.rows].map((row) =>
          row.map(({ children }) => inLine(children)).join(' '),
        ),
      );
    case 'code':
    case 'formula':
      return block.text;
    case 'rule':
      return '';
  }
}

// In place of something that is no text, a formula.
const OBJECT = '\ufffc';

/** Marks can stand in the middle of a word, so nothing comes between. `asDrawn` has the titles of
 * links, and one sign for each formula: nobody sees what they are written with. */
export const inLine = (inlines: Inline[], asDrawn = false): string =>
  inlines.map((inline) => inPhrase(inline, asDrawn)).join('');

function inPhrase(inline: Inline, asDrawn: boolean): string {
  switch (inline.kind) {
    case 'text':
    case 'box':
    case 'code':
    case 'unbroken':
      return inline.text;
    case 'formula':
      return asDrawn ? OBJECT : inline.text;
    case 'mention':
      return `@${inline.name}`;
    case 'break':
      return ' ';
    case 'link':
      return inLine(inline.children, asDrawn) + (asDrawn ? inline.title : '') + (inline.sign ?? '');
    case 'file':
      return inLine(inline.children, asDrawn) + (inline.sign ?? '');
    default:
      return inLine(inline.children, asDrawn);
  }
}

/** So many that a narrow page would break them into a line for each word. Such a cell keeps a width. */
export const isWordy = (words: string) => words.length > 20;

/** Whether WebKit would need seconds to make its lines end evenly. More than a third are signs and
 * spaces, `-----` or `a - a`, but no prose in any language; or it is long and can turn; or it has
 * more than two hundred formulas. */
export const isLoose = (words: string) =>
  (words.match(/[^\p{L}\p{M}\p{N}\ufffc]/gu)?.length ?? 0) * 3 > words.length ||
  (words.length > MAX_EVEN && canTurn(words)) ||
  words.split(OBJECT).length - 1 > MAX_EVEN_FORMULAS;
