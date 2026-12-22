// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { unturned } from '../markdown/hidden';
import { wordsIn } from '../parts/fileLine';
import type { File, Item, Listed } from '../wire';

/** What somebody says stands large. What he lays on the table beside it lies there. */
export type Laid = {
  sentence: string;
  /** Where its links lead, if that stands further down. */
  links?: string;
  text: string;
  files: { file: File; words: string }[];
};

// Longer than this it is no sentence any more.
const SENTENCE_CHARS = 120;
/** Where a paragraph ends, or something begins that is none. */
const END = /\n\s*(?:\n|[-+*>#`|]|\$\$|\\\[|\d+[.)])/;
/** `[1]: https://...` */
const LINK = /^ {0,3}\[[^\]]+\]:/;
/** Not a paragraph itself. */
const NO_WORDS = /^(?: {4}|\t|```|~~~|\$\$|\\\[|[>|]|[-+*] |\d+[.)] )/;

export function laidIn(item: Item | Listed): Laid {
  if (item.kind.type === 'post')
    return { sentence: unturned(item.kind.title), text: '', files: [] };
  if (!('mentions' in item)) return { sentence: unturned(item.body ?? ''), text: '', files: [] };
  const { body, files } = item;
  const texts: string[] = [];
  const laid: Laid['files'] = [];
  const again: string[] = [];
  for (const paragraph of body.split(/\n[^\S\n]*\n/)) {
    const lines = paragraph.split('\n').filter((line) => line.trim());
    const found = lines.flatMap((line) => fileIn(line.trim(), files) ?? []);
    if (found.length < lines.length) texts.push(paragraph);
    else
      for (const [at, one] of found.entries()) {
        // Each lies there once.
        if (laid.some(({ file }) => file === one.file)) again.push(lines[at] ?? '');
        else laid.push(one);
      }
  }
  const [first = '', ...others] = texts;
  const [sentence, rest] = saidIn(first);
  // Nobody has said where these belong.
  const named = linkedIn(body, files);
  const unnamed = files.filter((file) => !named.includes(file));
  const isLinks = (text: string) => text.split('\n').every((line) => LINK.test(line));
  return {
    sentence,
    links: others.filter(isLinks).join('\n\n'),
    text: [rest, ...others, ...again].filter(Boolean).join('\n\n'),
    files: [...laid, ...unnamed.map((file) => ({ file, words: '' }))],
  };
}

/** `![What it shows](name)`, alone on its line. */
function fileIn(line: string, files: readonly File[]): Laid['files'][number] | null {
  // From the end: a pattern would search anew from each bracket. A name can have `](` in it, but
  // never `<`.
  const address = line.lastIndexOf(line.endsWith('>)') ? '](<' : '](');
  const label = line.startsWith('![') ? 2 : 1;
  if (line[label - 1] !== '[' || address < label || !line.endsWith(')')) return null;
  const written = wordsIn(line.slice(address + 2, -1));
  const file = files.find(({ name }) => addressesOf(name).includes(written));
  const words = wordsIn(line.slice(label, address));
  return file ? { file, words: words === file.name ? '' : words } : null;
}

const addressesOf = (name: string) => [name, `<${name}>`, name.replaceAll(' ', '%20')];

/** Those that a text has a link to. */
export function linkedIn(text: string, files: readonly File[]): File[] {
  const plain = wordsIn(text);
  return files.filter(({ name }) =>
    addressesOf(name).some((address) => plain.includes(`](${address})`)),
  );
}

/** The first paragraph, and what follows it. */
function saidIn(text: string): [sentence: string, rest: string] {
  if (NO_WORDS.test(text)) return ['', text];
  const end = text.search(END);
  const [first, rest] = end < 0 ? [text, ''] : [text.slice(0, end), text.slice(end)];
  return [first.replace(/^#{1,6}\s+/, ''), rest.replace(/^(?:[^\S\n]*\n)+/, '')];
}

/** Beside the large seat there is room for two lines. What is longer lies there to be read, all but
 * its first sentence. */
export function shortened(laid: Laid): Laid {
  const { sentence, text } = laid;
  if ([...sentence].length <= SENTENCE_CHARS) return laid;
  const end = /[.!?…](?=\s)/.exec(sentence)?.index ?? SENTENCE_CHARS;
  const said = end < SENTENCE_CHARS ? sentence.slice(0, end + 1) : '';
  const rest = sentence.slice(said.length).trim();
  return { ...laid, sentence: said, text: [rest, text].filter(Boolean).join('\n\n') };
}

export type Lying = Laid['files'][number];

const isThere = ({ file }: Lying) => file.state === 'there';
const isPicture = ({ file }: Lying) => file.kind.type === 'picture';

/** Which of them lie there, and which are only named or counted. Pictures go first, and one that is
 * gone last. */
export function lyingIn(
  files: readonly Lying[],
  isRoomy: boolean,
): { shown: Lying[]; others: Lying[] } {
  const pictures = files.filter((one) => isThere(one) && isPicture(one));
  const documents = files.filter((one) => isThere(one) && !isPicture(one));
  const gone = files.filter((one) => !isThere(one));
  const inOrder = [...pictures, ...documents, ...gone];
  const [first, second] = inOrder;
  const isPair = isRoomy && first && second && isThere(first) === isThere(second);
  const shown = inOrder.slice(0, isPair ? 2 : 1);
  return { shown, others: inOrder.slice(shown.length) };
}

/** What everybody looks at. Nobody looks at what is gone, or at words. */
export const isSeen = (files: readonly Lying[]) => files.some(isThere);
