// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { MAX_FORMULA, MAX_LINE_FORMULA } from './bounds';

/** `raw` with the marks around it, `tex` without. */
export type FormulaToken = { type: 'formula'; raw: string; tex: string };

/** One on lines of its own, if the source begins with it. */
export function ownFormula(source: string): FormulaToken | undefined {
  const open = /^ {0,3}(\$\$|\\\[)/.exec(source);
  if (!open) return undefined;
  const close = open[1] === '$$' ? '$$' : '\\]';
  const near = source.slice(open[0].length, open[0].length + MAX_FORMULA + close.length);
  const end = near.indexOf(close);
  const tex = near.slice(0, Math.max(end, 0));
  const all = open[0].length + tex.length + close.length;
  const rest = /^[ \t]*(?:\n|$)/.exec(source.slice(all));
  if (!rest || /\n[ \t]*\n/.test(tex) || !isFormula(tex, close === '\\]')) return undefined;
  return { type: 'formula', raw: source.slice(0, all) + rest[0], tex };
}

// A line that is empty, or may begin one.
const NEXT = /\n(?:([ \t]*\n)| {0,3}(?=\$\$|\\\[))/g;

/** Where in a paragraph of this length one of its own begins, below the first line. */
export function placeOfOwn(source: string, length: number): number | null {
  for (const { 1: empty, index } of source.slice(0, length).matchAll(NEXT)) {
    if (empty) return null;
    if (ownFormula(source.slice(index + 1))) return index + 1;
  }
  return null;
}

// A backtick begins code. Shell variables and prices are no formulas: `$HOME/$USER`, `${A}-${B}`,
// `$(A)/$(B)`, `$(A)/$<`, `$5 and 10$`. None begins or ends with a slash: `($/hour), ($/day)`. Nor
// is the number of a process one: `/tmp/$$.log and /tmp/$$.err`.
const IN_LINE = new RegExp(
  String.raw`(?<![_$])(?:(?<![^\s([{*~\u2010-\uffff])\$\$([^$\n]{1,${MAX_LINE_FORMULA}})\$\$|\$(?![\s$/])((?:\\.|[^\\$\n${'`'}]){1,${MAX_LINE_FORMULA}})(?<![\s/])\$)(?![_^({$])`,
  'uy',
);
const IS_WORDLIKE = /[\p{L}\p{N}]/u;

function lineFormula(source: string, at: number): FormulaToken | undefined {
  IN_LINE.lastIndex = at;
  const found = IN_LINE.exec(source);
  const tex = found?.[1] ?? found?.[2];
  const isDouble = found?.[1] !== undefined;
  if (!found || !tex || !isFormula(tex, isDouble) || isProse(tex)) return undefined;
  // Glued to a word stand prices and variables, but also `Co$^{2+}$`, `H$\alpha$`, `Ca$_{3}$BiBr`.
  const [before = '', after = ''] = [source.charAt(at - 1), source.charAt(at + found[0].length)];
  if (IS_WORDLIKE.test(before) && !/^[\\^_{]/.test(tex)) return undefined;
  if (IS_WORDLIKE.test(after) && !/^(?:\^|_[{\d])/.test(tex)) return undefined;
  // `echo $$ > /tmp/x.$$`: with room on one side only the two do not belong together.
  if (isDouble && /^\s/.test(tex) !== /\s$/.test(tex)) return undefined;
  // `$2n$` and `$3/4$` are some, but not what begins with a price: `$5-10$`, `$5/mo or 10$`.
  if (/^\d/.test(tex) && !/[\\^_=<>+]|^[\d.,/]+$|^\S*[\p{L}(]\S*$/u.test(tex)) return undefined;
  return { type: 'formula', raw: found[0], tex };
}

/** `length` characters of the source are words. They, and the formulas that begin in them, which
 * can go on behind their end. */
export function withFormulas(source: string, length = source.length): (string | FormulaToken)[] {
  const parts: (string | FormulaToken)[] = [];
  const words = source.slice(0, length);
  let end = 0;
  for (let at = words.indexOf('$'); at >= 0; at = words.indexOf('$', at)) {
    const formula = lineFormula(source, at);
    if (!formula) {
      at += 1;
      continue;
    }
    if (at > end) parts.push(source.slice(end, at));
    parts.push(formula);
    at += formula.raw.length;
    end = at;
  }
  if (end < length) parts.push(source.slice(end, length));
  return parts;
}

/** `\(...\)`, if the source begins with it. */
export function bracketFormula(source: string): FormulaToken | undefined {
  if (!source.startsWith('\\(')) return undefined;
  const near = source.slice(2, 2 + MAX_LINE_FORMULA + 2);
  const tex = near.slice(0, Math.max(near.indexOf('\\)'), 0));
  if (tex.includes('\n') || !isFormula(tex, true) || isProse(tex)) return undefined;
  return { type: 'formula', raw: `\\(${tex}\\)`, tex };
}

/** With letters in the place of formulas, whose stars would end what is bold around them. */
export const maskFormulas = (source: string) =>
  withFormulas(source)
    .map((part) => (typeof part === 'string' ? part : 'a'.repeat(part.raw.length)))
    .join('');

/** The server knows no formulas and tells whom an `@` names, so such a one is text. Not so sure are
 * `\(`, which can be a bracket that somebody has escaped: `\(see below\)`, and `$$` in a sentence,
 * the number of a process. Between those, words alone are none. */
function isFormula(tex: string, isUnsure: boolean): boolean {
  // Between two dollars of prose can stand a link.
  if (!tex.trim() || /@|:\/\/|\]\(/.test(tex)) return false;
  return !isUnsure || !/\p{L}{3}/u.test(tex) || /[^\p{L}\p{M}\s.,;:!?'"’“”-]/u.test(tex);
}

/** Two words side by side, which would be drawn without the room between them, but not a list in
 * brackets: `$O(rows, cols)$`. Or a quotation mark: `"$BIN" "$@"`. */
const isProse = (tex: string) =>
  /"|\p{L}{3}(?:[,;.:](?![^([{]*[)\]}]))?\s+\p{L}{3}/u.test(tex.replace(COMMANDS, '\\'));
// With the words of those that set text.
const COMMANDS =
  /\\(?:(?:text|math|operatorname|[mhf]box|label|tag|begin|end)[a-zA-Z]*\*?\s*\{[^{}]*\}|[a-zA-Z]+)/g;
