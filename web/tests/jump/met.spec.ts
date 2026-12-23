// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import examples from '../../../crates/wire/examples.json' with { type: 'json' };
import type { Board } from '../../src/board/board';
import { Met } from '../../src/jump/met';

const boardOf = (swarm: string) => ({ swarm }) as Board;
const KESTRELS = ['kes', 'kestrel-care', 'kestrel-nine'];

test('whoever begins with more letters is known once all are who begin with fewer', () => {
  const [met, support] = [new Met(examples.limits), boardOf('support')];
  expect(met.of(support, 'k')).toBe(null);
  met.keep(support, 'k', ['kaya', ...KESTRELS]);
  expect(met.of(support, 'kes')).toEqual(KESTRELS);
  expect(met.of(support, 'kestrel-n')).toEqual(['kestrel-nine']);
  // Nobody is an answer too.
  expect(met.of(support, 'kx')).toEqual([]);
  // Those before it can be more, and nobody has said so of other letters.
  for (const letters of ['', 'r', 'ak']) expect(met.of(support, letters)).toBe(null);
  met.keep(support, 'x', []);
  expect(met.of(support, 'xq')).toEqual([]);
});

test('as many names as an answer can have may be cut, and more letters are asked for', () => {
  const [met, support] = [new Met(examples.limits), boardOf('support')];
  const many = Array.from({ length: examples.limits.names_max }, (_, at) => `kestrel-${at}`);
  met.keep(support, 'k', many);
  expect(met.of(support, 'k')).toEqual(many);
  expect(met.of(support, 'ke')).toBe(null);
  met.keep(support, 'ke', many.slice(1));
  expect(met.of(support, 'kestrel-3')).toEqual(['kestrel-3']);
  // Back at the first letter they are as they were.
  expect(met.of(support, 'k')).toEqual(many);
});

test('the answer to just these letters stands before what a shorter beginning says, and the last before older ones', () => {
  const [met, support] = [new Met(examples.limits), boardOf('support')];
  met.keep(support, 'k', ['kes']);
  met.keep(support, 'kes', KESTRELS);
  expect(met.of(support, 'kes')).toEqual(KESTRELS);
  expect(met.of(support, 'kest')).toEqual(KESTRELS.slice(1));
});

test('each swarm answers for itself, and nothing is kept for one that comes anew or for the next search', () => {
  const [met, support, office] = [new Met(examples.limits), boardOf('support'), boardOf('office')];
  met.keep(support, 'k', KESTRELS);
  met.keep(office, 'k', []);
  expect(met.of(support, 'kes')).toEqual(KESTRELS);
  expect(met.of(office, 'kes')).toEqual([]);
  expect(met.of(boardOf('support'), 'kes')).toBe(null);
  met.forget();
  for (const board of [support, office]) expect(met.of(board, 'kes')).toBe(null);
});
