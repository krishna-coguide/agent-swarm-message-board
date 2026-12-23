// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Found } from './begun';
import type { DraftFile, Sent, Words } from './board';
import type { Kept, Text } from './kept';
import type { Mark } from './named';
import { keyOf } from './shared';
import { isUnconfirmed } from './stake';

const NEW = 'new';
export const draftKey = (on: Mark | null): string => (on ? keyOf(on) : NEW);

type Letter = Pick<Sent, 'id' | 'call' | 'state'> & { readonly written: number };

/** What this page has open of a swarm. It counts before what the browser has kept. */
type Open = {
  readonly drafts: readonly [string, { readonly written: Text | null }][];
  readonly sents: readonly Letter[];
  /** The bytes of a file, `draft` being the key of its text if that is one. */
  sourceOf(file: DraftFile, draft: string | null): Blob | null;
};
const NOTHING_OPEN: Open = { drafts: [], sents: [], sourceOf: () => null };

/** `at`: when she last wrote it, in ms. */
export type Timed = { readonly at: number; readonly words: Words };

/** Without what is only blanks. */
export const latestFirst = (all: readonly Timed[]): Words[] =>
  [...all]
    .sort((a, b) => b.at - a.at)
    .map(({ words }) => words)
    .filter(({ title, body, files }) => `${title}${body}`.trim() !== '' || files.length > 0);

/** Everything she has written there that is not posted. */
export function wordsOf(kept: Kept, open: Open = NOTHING_OPEN): Timed[] {
  const drafts = new Map(kept.drafts().map(({ on, text }) => [draftKey(on), text]));
  for (const [key, { written }] of open.drafts) {
    if (written) drafts.set(key, written);
    else drafts.delete(key);
  }
  const isOpen = ({ id }: { id: string }) => open.sents.some((sent) => sent.id === id);
  const letters = [...open.sents, ...kept.letters().filter((letter) => !isOpen(letter))];
  const filesOf = (files: readonly DraftFile[], draft: string | null) =>
    files.map((file) => {
      return { name: file.name, size: file.size, source: open.sourceOf(file, draft) };
    });
  const begun = [...drafts].map(([id, { title, body, files, changedAt }]) => {
    const isReply = id !== NEW;
    return {
      at: changedAt,
      words: { id, isReply, title, body, files: filesOf(files, id), isUnconfirmed: false },
    };
  });
  const sent = letters.map((letter) => {
    const { id, call, written } = letter;
    const isReply = call.type === 'comment';
    const title = isReply ? '' : call.title;
    const files = filesOf(call.files, null);
    const words = { id, isReply, title, body: call.body, files };
    return { at: written, words: { ...words, isUnconfirmed: isUnconfirmed(letter) } };
  });
  return [...begun, ...sent];
}

/** A New post that belongs to no swarm yet. */
export function wordsAnywhere(
  { id, text }: Found,
  sourceOf: (file: DraftFile) => Blob | null,
): Timed {
  const { title, body, changedAt } = text;
  const files = text.files.map((file) => {
    return { name: file.name, size: file.size, source: sourceOf(file) };
  });
  return { at: changedAt, words: { id, isReply: false, title, body, files, isUnconfirmed: false } };
}
