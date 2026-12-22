// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { Marked, type MarkedToken, type Token, Tokenizer, type Tokens } from 'marked';
import { isUnbroken, MAX_CELLS } from './bounds';
import {
  bracketFormula,
  type FormulaToken,
  maskFormulas,
  ownFormula,
  placeOfOwn,
  withFormulas,
} from './dollars';

// As `names_in_plain` of crates/server, which decides whom a text tells. Everything that follows the
// sign belongs to the name, so `@Heron` and `@heron_ops` are names too, only nobody has them.
const NAME = /(?<![\p{Alphabetic}\p{N}])@([\p{Alphabetic}\p{N}_-]+)/gu;
const WORD = /\P{White_Space}+/gu;

/** Every `@name` of a text without marks, and its place. */
export function namesInPlain(text: string): { name: string; start: number; end: number }[] {
  return Array.from(text.matchAll(WORD)).flatMap(({ 0: word, index: wordStart }) =>
    // The rest is a web address, and an `@` in it is no name.
    Array.from((word.split('://', 1)[0] ?? '').matchAll(NAME), ({ 0: sign, 1: name, index }) => ({
      name: name ?? '',
      start: wordStart + index,
      end: wordStart + index + sign.length,
    })),
  );
}

/** What stands in a paragraph, heading, cell or line of a list. An unbroken text is not read. */
export type InlineToken = MarkedToken | { type: 'unbroken'; raw: string } | FormulaToken;
export type BlockToken = MarkedToken | FormulaToken;

export function lex(body: string, maxCells = MAX_CELLS, hasFormulas = false): Token[] {
  let cells = 0;
  const marked = new Marked({
    hooks: hasFormulas ? { emStrongMask: maskFormulas } : null,
    // In each of these, false leaves the decision to marked and undefined means "not this".
    tokenizer: {
      def(source) {
        const isFootnote = /^ {0,3}\[\^/.test(source);
        return isFootnote ? undefined : false;
      },
      del(source) {
        return source.startsWith('~~') ? false : undefined;
      },
      // marked looks for the line under a heading once more at each line of an item, which takes
      // over 25 seconds for 60 KB of wrapped prose.
      lheading(source) {
        if (!this.lexer.state.top) {
          const [paragraph = ''] = source.split(/\n[ \t]*\n/, 1);
          if (!/^ {0,3}(?:=+|-+)[ \t]*$/m.test(paragraph)) return undefined;
        }
        // A line with nothing but `=` can stand in a formula.
        const all = hasFormulas && this.rules.block.lheading.exec(source)?.[0];
        const end = all ? placeOfOwn(source, all.length) : null;
        return end !== null && Tokenizer.prototype.lheading.call(this, source.slice(0, end));
      },
      // The first that is asked at every line.
      fences(source) {
        return (hasFormulas && asCode(ownFormula(source))) || false;
      },
      paragraph(source) {
        // Looking on to the next empty line at each paragraph took seconds for a file of 1 MiB.
        const all = hasFormulas && this.rules.block.paragraph.exec(source)?.[0];
        const end = all ? placeOfOwn(source, all.length) : null;
        return end !== null && Tokenizer.prototype.paragraph.call(this, source.slice(0, end));
      },
      escape(source) {
        return (hasFormulas && asText(bracketFormula(source))) || false;
      },
      inlineText(source) {
        const token = Tokenizer.prototype.inlineText.call(this, source);
        if (!hasFormulas || !token) return token;
        // The star of `$a*b$` is none of marked's: the words reach to the end of the formula. What
        // is one in them, post.ts decides.
        const raw = withFormulas(source, token.raw.length).map(rawOf).join('');
        return raw.length > token.raw.length ? { ...token, raw, text: raw } : token;
      },
      table(source) {
        const table = this.rules.block.table.exec(source);
        if (!table) return undefined;
        const [all, head = '', delimiters = '', body = ''] = table;
        const columns = delimiters.replace(this.rules.other.tableAlignChars, '').split('|').length;
        const rows = body.trimEnd().split('\n');
        // marked fills short rows up to the header, so 64 KB can ask for 128 million cells.
        // Stopping the worker is too late for the memory: count before they are made. The rule
        // also finds a heading that is underlined. One column multiplies nothing.
        if (columns > 1) cells += columns * rows.length;
        if (cells > maxCells) throw new RangeError('too many cells');
        const kept = rows.map((row) => keepSurplus(row, columns)).join('\n');
        const token = Tokenizer.prototype.table.call(this, `${head}\n${delimiters}\n${kept}`);
        // marked goes on behind what it finds in raw, so that must be the original.
        return token && { ...token, raw: all.trimEnd() };
      },
    },
  });
  const lexer = new marked.Lexer(marked.defaults);
  lexer.blockTokens(body.replace(/\r\n?/g, '\n'), lexer.tokens);
  lexer.inlineQueue = lexer.inlineQueue.filter(({ src, tokens }) => {
    if (!isUnbroken(src)) return true;
    tokens.push({ type: 'unbroken', raw: src } satisfies InlineToken);
    return false;
  });
  // Nothing more to find: this reads the queue.
  return lexer.lex('');
}

// marked hands on what it gets, and asks only for `raw`. Its types know no tokens of others here.
const asCode = (token?: FormulaToken) => token as unknown as Tokens.Code | undefined;
const asText = <Token>(token?: FormulaToken) => token as unknown as Token | undefined;

const rawOf = (part: string | FormulaToken) => (typeof part === 'string' ? part : part.raw);

/** marked drops the cells beyond the header. With their pipes escaped the last cell has them. */
function keepSurplus(row: string, columns: number): string {
  let pipes = /^\s*\|/.test(row) ? -1 : 0;
  return row.replace(/(?<!\\)((?:\\\\)*)\|(?!\s*$)/g, (pipe, backslashes: string) => {
    pipes += 1;
    return pipes < columns ? pipe : `${backslashes}\\|`;
  });
}
