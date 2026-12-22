// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { History } from '../../src/writing/history';

/** Types letter by letter. Here each word is a step. */
function type(history: History<string>, before: string, words: string): string {
  let now = before;
  for (const letter of words) {
    now += letter;
    history.did(now, 'typed', letter === ' ');
  }
  return now;
}

test('undo goes back step by step, and redo to the last letter', () => {
  const history = new History('');
  type(history, '', 'Good morning all');
  expect([history.back(), history.back(), history.back(), history.back()]).toEqual([
    'Good morning',
    'Good',
    '',
    null,
  ]);
  expect([history.forth(), history.forth(), history.forth(), history.forth()]).toEqual([
    'Good',
    'Good morning',
    'Good morning all',
    null,
  ]);
});

test('what is put in is a step of its own, also in the middle of a word', () => {
  const history = new History('');
  type(history, '', 'Ask @sal');
  history.did('Ask @sales-lead', 'other');
  type(history, 'Ask @sales-lead', 's');
  expect([history.back(), history.back(), history.back()]).toEqual([
    'Ask @sales-lead',
    'Ask @sal',
    'Ask',
  ]);
});

test('whoever writes on after an undo begins from there, and what was undone is gone', () => {
  const history = new History('');
  type(history, '', 'One two');
  history.back();
  type(history, 'One', 's');
  expect(history.forth()).toBeNull();
  expect([history.back(), history.back(), history.back()]).toEqual(['One', '', null]);
});

test('a long evening keeps the last two hundred steps', () => {
  const history = new History(0);
  for (let step = 1; step <= 1000; step += 1) history.did(step, 'other');
  let oldest = 1000;
  for (let there = history.back(); there !== null; there = history.back()) oldest = there;
  expect(oldest).toBe(800);
});
