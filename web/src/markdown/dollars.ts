// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { MAX_FORMULA, MAX_LINE_FORMULA } from './bounds';

/** `raw` with the marks around it, `tex` without. */
export type FormulaToken = { type: 'formula'; raw: string; tex: string };
/** Words with formulas between them. */
export type RunToken = { type: 'run'; raw: string; parts: (string | FormulaToken)[] };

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
// `$(A)/$(B)`, `$(A)/$<`, `$5 and 10$`. None ends with a slash. Nor is the number of a process one:
// `/tmp/$$.log and /tmp/$$.err`.
const IN_LINE = new RegExp(
  String.raw`(?<![\p{L}\p{N}_$])(?:(?<![^\s([{*~\u2010-\uffff])\$\$([^$\n]{1,${MAX_LINE_FORMULA}})\$\$|\$(?![\s$])((?:\\.|[^\\$\n${'`'}]){1,${MAX_LINE_FORMULA}})(?<![\s/])\$)(?![\p{L}\p{N}_({$])`,
  'uy',
);

function lineFormula(source: string, at: number): FormulaToken | undefined {
  IN_LINE.lastIndex = at;
  const found = IN_LINE.exec(source);
  const tex = found?.[1] ?? found?.[2];
  const isDouble = found?.[1] !== undefined;
  if (!found || !tex || !isFormula(tex, isDouble)) return undefined;
  // `echo $$ > /tmp/x.$$`: with room on one side only the two do not belong together.
  if (isDouble && /^\s/.test(tex) !== /\s$/.test(tex)) return undefined;
  if (/^\d/.test(tex) && !/[\\^_=<>+]/.test(tex)) return undefined;
  return { type: 'formula', raw: found[0], tex };
}

/** `length` characters of the source are words. With the formulas that begin in them, which can go
 * on behind their end. */
export function runWithFormulas(source: string, length: number): RunToken | undefined {
  const parts: RunToken['parts'] = [];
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
  if (!parts.length) return undefined;
  if (end < length) parts.push(source.slice(end, length));
  return { type: 'run', raw: source.slice(0, Math.max(end, length)), parts };
}

/** `\(...\)`, if the source begins with it. */
export function bracketFormula(source: string): FormulaToken | undefined {
  if (!source.startsWith('\\(')) return undefined;
  const near = source.slice(2, 2 + MAX_LINE_FORMULA + 2);
  const tex = near.slice(0, Math.max(near.indexOf('\\)'), 0));
  if (tex.includes('\n') || !isFormula(tex, true)) return undefined;
  return { type: 'formula', raw: `\\(${tex}\\)`, tex };
}

/** With letters in the place of formulas, whose stars would end what is bold around them. */
export function maskFormulas(source: string): string {
  const run = runWithFormulas(source, source.length);
  if (!run) return source;
  return run.parts
    .map((part) => (typeof part === 'string' ? part : 'a'.repeat(part.raw.length)))
    .join('');
}

/** The server knows no formulas and tells whom an `@` names, so such a one is text. Not so sure are
 * `\(`, which can be a bracket that somebody has escaped: `\(see below\)`, and `$$` in a sentence,
 * the number of a process. Between those, words alone are none. */
function isFormula(tex: string, isUnsure: boolean): boolean {
  // Between two dollars of prose can stand a link.
  if (!tex.trim() || /@|:\/\/|\]\(/.test(tex)) return false;
  return !isUnsure || !/\p{L}{3}/u.test(tex) || /[^\p{L}\p{M}\s.,;:!?'"’“”-]/u.test(tex);
}
