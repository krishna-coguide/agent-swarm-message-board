// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { isNewer, Kept } from '../../src/board/kept';
import { stakeIn } from '../../src/board/stake';
import { clearLeft, forget, losesAnywhere, remember, swarms } from '../../src/remembered';

const EMPTY = {
  title: '',
  body: '',
  topics: [],
  new_topics: [],
  files: [],
  to: null,
  about: null,
  awaitsPlace: false,
  changedAt: 7,
};
const REFUSAL = { code: 'cannot_store' } as const;

test.beforeEach(() => {
  const entries: Record<string, string> = Object.create({
    getItem: (key: string) => entries[key] ?? null,
    setItem: (key: string, value: string) => void (entries[key] = value),
    removeItem: (key: string) => void Reflect.deleteProperty(entries, key),
  });
  Object.assign(globalThis, { localStorage: entries });
});

test('a mark is for one post, not for the next that gets its number', () => {
  const kept = new Kept('atlas', 'dana');
  kept.markRead({ item: 52, posted_at: 100 });
  expect(kept.isRead({ item: 52, posted_at: 100 })).toBe(true);
  expect(kept.isRead({ item: 52, posted_at: 200 })).toBe(false);
  expect(new Kept('atlas', 'moss').isRead({ item: 52, posted_at: 100 })).toBe(false);
});

test('older posts count as read only once there are 2,000 marks', () => {
  const kept = new Kept('atlas', 'dana');
  for (let item = 2; item <= 2_000; item += 1) kept.markRead({ item, posted_at: item });
  expect(kept.isRead({ item: 1, posted_at: 1 })).toBe(false);
  kept.markRead({ item: 2_001, posted_at: 2_001 });
  expect(kept.isRead({ item: 1, posted_at: 1 })).toBe(true);
});

test('two tabs do not take each other the marks', () => {
  const [one, other] = [new Kept('atlas', 'dana'), new Kept('atlas', 'dana')];
  one.markRead({ item: 1, posted_at: 1 });
  other.markRead({ item: 2, posted_at: 2 });
  one.markRead({ item: 3, posted_at: 3 });
  expect(one.isRead({ item: 2, posted_at: 2 })).toBe(true);
});

test('texts come back as they were, also after another name was signed in here', () => {
  const kept = new Kept('atlas', 'dana');
  remember({ swarm: 'atlas', name: 'dana' });
  const post = {
    item: 52,
    author: 'heron',
    posted_at: 1,
    kind: { type: 'post', title: 'a' },
  } as const;
  const text = { ...EMPTY, body: 'half a line', to: 55 };
  const call = { type: 'comment' as const, to: 55, body: 'sent', files: [] };
  const letter = {
    id: 'a',
    call,
    on: { item: 52, posted_at: 1 },
    whom: null,
    about: null,
    from: null,
    by: 'dana',
    written: 7,
    at: 7,
    after: 60,
    refusal: REFUSAL,
  };
  kept.keepDraft(post, text);
  kept.keepLetter(letter);
  localStorage.setItem('of/atlas/dana/sent/b', '{"an":"older page"}');
  const later = new Kept('atlas', 'dana');
  expect(later.draft(post)).toEqual(text);
  expect(later.draft({ ...post, posted_at: 2 })).toBe(null);
  expect(later.letters()).toEqual([letter]);

  // Somebody else signs in here and out again, and neither sees nor clears them.
  const moss = { swarm: 'atlas', name: 'moss' };
  remember(moss);
  expect(new Kept('atlas', 'moss').draft(post)).toBe(null);
  expect(stakeIn(moss, null)).toEqual([]);
  forget(moss);
  expect(new Kept('atlas', 'dana').draft(post)).toEqual(text);
  expect(new Kept('atlas', 'dana').letters()).toEqual([letter]);

  // She signs out in a tab from before moss came.
  remember(moss);
  new Kept('atlas', 'moss').keepDraft(post, text);
  forget({ swarm: 'atlas', name: 'dana' });
  expect(stakeIn({ swarm: 'atlas', name: 'dana' }, null)).toEqual([]);
  expect(new Kept('atlas', 'moss').draft(post)).toEqual(text);
});

// Written out, not made by today's code: this is what lies in the browsers of the first users. Never
// change a line of it, only add what a later page writes.
const KEPT_BY_THE_FIRST_PAGE = {
  'of/atlas/dana/draft/52/1797902000':
    '{"title":"","body":"Since noon, and","topics":[],"new_topics":[],"to":55,"about":null,"changedAt":1797902100000}',
  'of/atlas/dana/sent/one':
    '{"id":"one","call":{"type":"post","title":"Refunds fail","body":"Since noon","topics":["refunds"],"new_topics":[]},"on":null,"by":"dana","at":1797902100000,"after":52,"refusal":null}',
  'of/atlas/dana/sent/two':
    '{"id":"two","call":{"type":"comment","to":55,"body":"Same here"},"on":{"item":52,"posted_at":1797902000},"by":"dana","at":1797902200000,"after":55,"refusal":{"code":"cannot_store"}}',
};

test('what the first page kept is still there in every later one', () => {
  Object.assign(localStorage, KEPT_BY_THE_FIRST_PAGE);
  const kept = new Kept('atlas', 'dana');
  expect(kept.draft({ item: 52, posted_at: 1_797_902_000 })?.body).toBe('Since noon, and');
  expect(kept.letters().map(({ call }) => call.body)).toEqual(['Since noon', 'Same here']);
});

test('a text without a field that came later gets an empty one', () => {
  const file = '{"name":"hours.png","file":"ab","size":9}';
  const later = '{"name":"b","file":"cd","size":9,"kind":{"type":"song"},"remarks":["loud"]}';
  localStorage.setItem(
    'of/atlas/dana/draft/new',
    `{"title":"Refunds","body":"Since","files":[${file},${later}]}`,
  );
  localStorage.setItem(
    'of/atlas/dana/sent/one',
    `{"id":"one","call":{"type":"post","title":"a","body":"b","files":[${file}]},"by":"dana","at":7}`,
  );
  const known = { size: 9, kind: null, remarks: [] };
  const files = [{ name: 'hours.png', file: 'ab', ...known }];
  const kept = new Kept('atlas', 'dana');
  const both = [...files, { name: 'b', file: 'cd', ...known }];
  const text = { title: 'Refunds', body: 'Since', files: both };
  expect(kept.draft(null)).toEqual({ ...EMPTY, ...text, changedAt: 0 });
  expect(kept.letters()).toMatchObject([{ call: { topics: [], new_topics: [], files }, on: null }]);
});

test('no room in the browser: it says so until each text is kept or gone', () => {
  const kept = new Kept('atlas', 'dana');
  const on = { item: 52, posted_at: 1 };
  const { setItem } = localStorage;
  const long = { ...EMPTY, body: 'long' };
  Object.getPrototypeOf(localStorage).setItem = (key: string, value: string) => {
    if (value.includes('long')) throw new Error('full');
    setItem(key, value);
  };
  kept.keepDraft(on, long);
  expect(kept.hasUnkept).toBe(true);
  // Something small still fits. That does not keep the long one.
  kept.markRead(on);
  kept.keepDraft(null, { ...EMPTY, body: 'short' });
  expect(kept.hasUnkept).toBe(true);
  Object.getPrototypeOf(localStorage).setItem = setItem;
  kept.keepDraft(on, long);
  expect(kept.hasUnkept).toBe(false);
});

test('a refused comment is lost nowhere: not to a new text, a reload or a second tab', () => {
  const [one, other] = [new Kept('atlas', 'dana'), new Kept('atlas', 'dana')];
  const on = { item: 52, posted_at: 1 };
  const call = { type: 'comment' as const, to: 55, body: 'refused', files: [] };
  const letter = {
    id: 'a',
    call,
    on,
    whom: null,
    about: null,
    from: null,
    by: 'dana',
    written: 7,
    at: 7,
    after: 60,
    refusal: REFUSAL,
  };
  one.keepLetter(letter);
  one.keepDraft(on, { ...EMPTY, body: 'the next' });
  other.keepDraft(on, { ...EMPTY, body: 'the next, longer' });
  expect(new Kept('atlas', 'dana').letters()).toEqual([letter]);
  one.takeBack(letter, one.draft(on));
  const later = new Kept('atlas', 'dana');
  expect(later.letters()).toEqual([]);
  expect(later.draft(on)).toMatchObject({ body: 'refused\n\nthe next, longer', to: 55 });
});

test('a refused text is sent only by the tab that has it, and never nowhere in between', () => {
  const [one, other] = [new Kept('atlas', 'dana'), new Kept('atlas', 'dana')];
  const call = { type: 'comment' as const, to: 55, body: 'refused', files: [] };
  const letter = {
    id: 'a',
    call,
    on: null,
    whom: null,
    about: null,
    from: null,
    by: 'dana',
    written: 7,
    at: 7,
    after: 60,
  };
  one.keepLetter({ ...letter, refusal: REFUSAL });
  const [ofOne] = one.letters();
  const [ofOther] = other.letters();
  if (!ofOne || !ofOther) throw new Error('it is kept');
  const sent = one.renew(ofOne, 70);
  expect(sent).toMatchObject({ written: 7, after: 70, refusal: null });
  expect(other.letters()).toEqual([sent]);
  // Pressed there as well, also long after it was posted.
  expect(other.renew(ofOther, 70)).toBe(null);
  if (sent) one.dropLetter(sent);
  expect(other.renew(ofOther, 70)).toBe(null);
  expect(other.letters()).toEqual([]);
});

test('a refused text for which the browser has no room can still be sent', () => {
  localStorage.setItem = () => {
    throw new Error('full');
  };
  const kept = new Kept('atlas', 'dana');
  const call = { type: 'comment' as const, to: 55, body: 'refused', files: [] };
  const letter = {
    id: 'a',
    call,
    on: null,
    whom: null,
    about: null,
    from: null,
    by: 'dana',
    written: 7,
    at: 7,
    after: 60,
  };
  kept.keepLetter({ ...letter, refusal: REFUSAL });
  expect(kept.renew({ ...letter, refusal: REFUSAL }, 70)).toMatchObject({ refusal: null });
});

test('a post the server refuses keeps its title, topics and files, and loses none of the next', () => {
  const kept = new Kept('atlas', 'dana');
  const hours = { name: 'hours.png', file: 'a'.repeat(64), size: 9, kind: null, remarks: [] };
  const copy = { ...hours, name: 'copy.png' };
  // A browser gives every pasted picture the same name.
  const other = { ...hours, file: 'b'.repeat(64) };
  const call = {
    type: 'post' as const,
    title: 'First',
    body: 'one',
    topics: ['release'],
    new_topics: ['relase'],
    files: [hours],
  };
  kept.keepDraft(null, {
    ...EMPTY,
    title: 'Second',
    body: 'two',
    topics: ['release', 'builds'],
    files: [hours, other, copy],
  });
  kept.takeBack(
    {
      id: 'a',
      call,
      on: null,
      whom: null,
      about: null,
      from: null,
      by: 'dana',
      written: 7,
      at: 7,
      after: 60,
      refusal: REFUSAL,
    },
    kept.draft(null),
  );
  expect(new Kept('atlas', 'dana').draft(null)).toMatchObject({
    title: 'First',
    body: 'one\n\nSecond\n\ntwo',
    topics: ['release', 'builds'],
    new_topics: ['relase'],
    files: [hours, other, copy],
    to: null,
  });
});

test('after a power cut a number given out again is newer than the last visit', () => {
  const kept = new Kept('atlas', 'dana');
  const releases = { type: 'topic', name: 'releases' } as const;
  expect(kept.lastOpened(releases)).toBe(null);
  kept.keepOpened(releases, { item: 60, posted_at: 100 });
  const mark = kept.lastOpened(releases);
  expect(mark && isNewer({ item: 60, posted_at: 100 }, mark)).toBe(false);
  expect(mark && isNewer({ item: 58, posted_at: 200 }, mark)).toBe(true);
});

test('a post that belongs to no swarm goes with the last one, and only hers', () => {
  const [atlas, support] = [
    { swarm: 'atlas', name: 'dana' },
    { swarm: 'support', name: 'dana' },
  ];
  const begin = (id: string, ...names: string[]) => {
    for (const who of names) localStorage.setItem(`of/${who}/anywhere/${id}`, '{}');
    localStorage.setItem(`anywhere/${id}`, JSON.stringify({ text: { ...EMPTY, body: 'begun' } }));
  };
  for (const who of [atlas, support]) remember(who);
  begin('a', 'atlas/dana', 'support/dana');
  begin('b', 'atlas/moss');
  begin('d', 'atlas/heron');
  localStorage.setItem('of/atlas/dana/anywhere/c', '{}');
  localStorage.setItem('anywhere/c', 'of a page that nobody knows');
  expect(losesAnywhere([support])).toBe(false);
  // By the time of the answer somebody else is in.
  remember({ swarm: 'support', name: 'moss' });
  forget(support);
  expect(Object.keys(localStorage).join()).not.toContain('support/dana');
  expect(localStorage.getItem('anywhere/a')).not.toBeNull();
  expect(losesAnywhere([atlas])).toBe(true);
  remember({ swarm: 'atlas', name: 'heron' });
  forget(atlas);
  const left = Object.keys(localStorage).filter((key) => key.startsWith('anywhere/'));
  expect(left).toEqual(['anywhere/b', 'anywhere/d']);
});

test('no room for another name: she has not signed out, and nothing of hers goes', () => {
  const dana = { swarm: 'atlas', name: 'dana' };
  remember(dana);
  const draft = 'of/atlas/dana/draft/new';
  localStorage.setItem(draft, 'hers');
  const { setItem } = localStorage;
  const prototype = Object.getPrototypeOf(localStorage);
  prototype.setItem = () => {
    throw new Error('full');
  };
  remember({ swarm: 'atlas', name: 'heron' });
  expect(swarms()).toEqual([]);
  clearLeft(dana);
  expect(localStorage.getItem(draft)).toBe('hers');
  prototype.setItem = setItem;
  // She signs out, and another tab writes late, when somebody else is in already.
  forget(dana);
  remember({ swarm: 'atlas', name: 'heron' });
  localStorage.setItem('of/atlas/dana/refused', '1');
  clearLeft(dana);
  expect(Object.keys(localStorage)).toEqual(['of/atlas/heron/in', 'name/atlas']);
});

test('her name stands there without the mark: she is in, and only her signing out takes what is hers', () => {
  const dana = { swarm: 'atlas', name: 'dana' };
  const draft = 'of/atlas/dana/draft/new';
  // A tab from before an update signs her in.
  localStorage.setItem('name/atlas', 'dana');
  localStorage.setItem(draft, 'hers');
  clearLeft(dana);
  expect(localStorage.getItem(draft)).toBe('hers');
  forget(dana);
  expect(Object.keys(localStorage)).toEqual([]);
  // Somebody else is in, and what a tab has written late of hers is nobody's.
  remember({ swarm: 'atlas', name: 'heron' });
  localStorage.setItem(draft, 'late');
  clearLeft(dana);
  expect(localStorage.getItem(draft)).toBeNull();
});

test('signing out says what it would lose, in the browser or only on the page', () => {
  const dana = { swarm: 'atlas', name: 'dana' };
  const kept = new Kept('atlas', 'dana');
  const call = { type: 'comment' as const, to: 55, body: 'sent', files: [] };
  const letter = {
    id: 'a',
    call,
    on: null,
    whom: null,
    about: null,
    from: null,
    by: 'dana',
    written: 7,
    at: 7,
    after: 60,
    refusal: null,
  };
  const empty = { unsettled: [], unkeptBut: () => null };
  kept.markRead({ item: 52, posted_at: 1 });
  new Kept('support', 'dana').keepDraft(null, { ...EMPTY, body: 'elsewhere' });
  expect(stakeIn(dana, null)).toEqual([]);
  expect(stakeIn(dana, empty)).toEqual([]);
  expect(stakeIn(dana, { ...empty, unkeptBut: () => 'file' })).toEqual(['begun']);
  kept.keepLetter({ ...letter, refusal: REFUSAL });
  expect(stakeIn(dana, null)).toEqual(['begun']);
  kept.dropLetter(letter);
  kept.keepDraft({ item: 52, posted_at: 1 }, { ...EMPTY, body: 'begun' });
  expect(stakeIn(dana, null)).toEqual(['begun']);
  kept.keepLetter(letter);
  expect(stakeIn(dana, null)).toEqual(['begun', 'unconfirmed']);
  kept.keepDraft({ item: 52, posted_at: 1 }, null);
  // It is no second loss that the letter itself is kept.
  expect(stakeIn(dana, null)).toEqual(['unconfirmed']);
});
