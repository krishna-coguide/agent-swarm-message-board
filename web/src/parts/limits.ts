// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { limits } from '../../../crates/wire/examples.json';

// As in `is_hidden` of crates/wire, and the two that turn letters round by force. A model reads
// what no person sees.
const HIDDEN = /[\u{202d}\u{202e}\u{e0000}-\u{e01ef}]/u;

// A title is one line.
const BREAKING = /[\p{Cc}\u2028\u2029]/u;

const bytesOf = (text: string) => new TextEncoder().encode(text).length;

// Each says why the server would refuse, in words, or null. It checks again itself.

/** Spaces at both ends are no fault: they are taken off when it is sent. `what` says what is too
 * long, where it could be something else. */
export function titleProblem(title: string, what = ''): string | null {
  const hidden = HIDDEN.exec(title) ?? BREAKING.exec(title.trim());
  if (hidden) return `The title has ${hiddenIn(hidden)}`;
  const over = [...title.trim()].length - limits.title_max_chars;
  return over > 0
    ? `${what}${charactersOf(over)} too long. At most ${limits.title_max_chars}.`
    : null;
}

export function bodyProblem(body: string): string | null {
  return textProblem(body, limits.body_max_bytes);
}

export function commentProblem(body: string): string | null {
  return textProblem(body, limits.comment_max_bytes);
}

/** `named` counts every name once, whether anybody has it or not. */
export function namesProblem(named: number): string | null {
  const most = limits.item_max_mentions;
  const over = named - most;
  return over > 0 ? `More than ${most} names. Take ${['', 'one', 'two'][over] ?? over} out.` : null;
}

function textProblem(text: string, mostBytes: number): string | null {
  const hidden = HIDDEN.exec(text);
  if (hidden) {
    const line = text.slice(0, hidden.index).split('\n').length;
    return `Line ${line} has ${hiddenIn(hidden)}`;
  }
  let over = bytesOf(text) - mostBytes;
  if (over <= 0) return null;
  let characters = 0;
  for (const character of [...text].reverse()) {
    if (over <= 0) break;
    over -= bytesOf(character);
    characters += 1;
  }
  return `${charactersOf(characters)} too long.`;
}

function hiddenIn([character]: RegExpExecArray): string {
  return `a character that nobody can see, ${codeOf(character)}. Take it out to send this.`;
}

const codeOf = (character: string) => `U+${character.codePointAt(0)?.toString(16).toUpperCase()}`;

/** The server reads no file, so there they can be. Each stands as its code. */
export const withHiddenShown = (text: string) => text.replace(new RegExp(HIDDEN, 'gu'), codeOf);

const charactersOf = (count: number) => `${count} ${count === 1 ? 'character' : 'characters'}`;
