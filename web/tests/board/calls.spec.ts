// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { Calls } from '../../src/board/calls';
import type { AnyCall } from '../../src/board/checks';

const post = (title: string) => ({
  type: 'post' as const,
  title,
  body: '',
  topics: ['release'],
  new_topics: [],
  files: [],
});
const vote = (vote: 'up' | 'none') => ({ type: 'vote' as const, item: 52, vote });
const read = (item: number) => ({ type: 'read' as const, item, room: null });
const feed = { type: 'feed', source: { type: 'swarm' }, words: null, before: null } as const;
const topics = { type: 'topics' } as const;
const watch = { type: 'watch', source: { type: 'swarm' } } as const;
const REFUSED = { type: 'refused', refusal: { code: 'not_found' } } as const;

/** The other end of the line. It answers when a test says so. */
class Line {
  readonly calls = new Calls();
  readonly sent: AnyCall[] = [];
  private id = 0;

  connect(): void {
    this.calls.connected((id, call) => {
      this.id = id;
      this.sent.push(call);
    });
  }

  answer(): void {
    this.calls.answered(this.id, REFUSED);
  }

  answerAll(): void {
    for (let before = -1; before !== this.id;) {
      before = this.id;
      this.answer();
    }
  }
}

test('changes go in the order they were made, before what is wished for and the rest', () => {
  const line = new Line();
  const { calls } = line;
  void calls.ask(topics);
  void calls.ask(vote('up'));
  void calls.ask(post('a'));
  void calls.ask(vote('none'));
  line.connect();
  void calls.ask(feed);
  void calls.ask(read(53), { again: true });
  void calls.ask(read(52));
  void calls.ask(feed, { wished: true });
  void calls.ask(watch);
  line.answerAll();
  expect(line.sent).toEqual([
    vote('up'),
    watch,
    post('a'),
    vote('none'),
    read(52),
    feed,
    topics,
    feed,
    read(53),
  ]);
});

test('forty posts passed by are not forty calls', async () => {
  const line = new Line();
  line.connect();
  const answers: Promise<unknown>[] = [];
  let left = new AbortController();
  for (let item = 1; item <= 40; item += 1) {
    left.abort('passed by');
    left = new AbortController();
    answers.push(line.calls.ask(read(item), { signal: left.signal }).catch((reason) => reason));
  }
  line.answerAll();
  expect(line.sent).toEqual([read(1), read(40)]);
  const settled = await Promise.all(answers);
  expect(settled[0]).toEqual(REFUSED);
  expect(settled[1]).toBe('passed by');
  expect(settled[39]).toEqual(REFUSED);
});

test('after a lost connection the vote under way goes again, before the later ones', () => {
  const line = new Line();
  line.connect();
  void line.calls.ask(vote('up'));
  void line.calls.ask(vote('none'));
  line.calls.disconnected();
  line.connect();
  line.answerAll();
  expect(line.sent).toEqual([vote('up'), vote('up'), vote('none')]);
});

test('what goes on from something else is lost with the connection, sent or not', async () => {
  const line = new Line();
  line.connect();
  const lost = [line.calls.ask(feed), line.calls.ask(read(52)), line.calls.ask(watch)];
  line.calls.disconnected();
  lost.push(line.calls.ask(feed));
  expect(await Promise.all(lost)).toEqual(['lost', 'lost', 'lost', 'lost']);
  line.connect();
  expect(line.sent).toEqual([feed]);
});

test('a page that nothing goes on from is asked for again after a lost connection', async () => {
  const line = new Line();
  const answer = line.calls.ask(feed, { again: true });
  line.connect();
  line.calls.disconnected();
  line.connect();
  line.answer();
  expect(await answer).toEqual(REFUSED);
  expect(line.sent).toEqual([feed, feed]);
});

test('a post without an answer goes once more, then a person decides', async () => {
  const line = new Line();
  const answer = line.calls.ask(post('a'));
  for (let tries = 0; tries < 3; tries += 1) {
    line.connect();
    line.calls.disconnected();
  }
  expect(await answer).toBe('lost');
  expect(line.sent).toEqual([post('a'), post('a')]);
});

test('a post does not go out after its time, however long the computer slept', async () => {
  const line = new Line();
  const late = line.calls.ask(post('a'), { until: Date.now() - 1 });
  void line.calls.ask(vote('up'));
  line.connect();
  expect(await late).toBe('lost');
  expect(line.sent).toEqual([vote('up')]);
});

test('whoever asks the same question while it is open gets that answer', async () => {
  const line = new Line();
  line.connect();
  const answers = [line.calls.ask(topics), line.calls.ask(topics)];
  line.calls.disconnected();
  answers.push(line.calls.ask(topics));
  line.connect();
  line.answerAll();
  expect(await Promise.all(answers)).toEqual([REFUSED, REFUSED, REFUSED]);
  expect(line.sent).toEqual([topics, topics]);
});

test('whoever asks after a change gets an answer that knows of it', () => {
  const line = new Line();
  line.connect();
  void line.calls.ask(topics);
  void line.calls.ask(vote('up'));
  void line.calls.ask(topics);
  void line.calls.ask(topics);
  line.answerAll();
  expect(line.sent).toEqual([topics, vote('up'), topics]);
});

test('a question that can be taken back is asked for itself', async () => {
  const line = new Line();
  const leaving = new AbortController();
  const left = line.calls.ask(topics, { signal: leaving.signal });
  const stays = line.calls.ask(topics);
  leaving.abort(new Error('gone'));
  line.connect();
  line.answerAll();
  await expect(left).rejects.toThrow('gone');
  expect(await stays).toEqual(REFUSED);
  expect(line.sent).toEqual([topics]);
});

test('an answer from an old connection settles nothing', () => {
  const line = new Line();
  line.connect();
  void line.calls.ask(vote('up'));
  void line.calls.ask(vote('none'));
  line.calls.disconnected();
  line.connect();
  line.calls.answered(1, REFUSED);
  expect(line.sent).toEqual([vote('up'), vote('up')]);
});
