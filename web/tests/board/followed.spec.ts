import { expect, test } from '@playwright/test';
import {
  type AskComments,
  besides,
  firstNewIn,
  hear,
  letIn,
  readTalks,
  type Talks,
  waitingIn,
} from '../../src/board/followed';
import type { Named } from '../../src/board/named';

const PAGE = 50;
const [LOUD, QUIET, SILENT] = [1, 2, 3];

const comment = (item: number, on: number, author = 'heron'): Named => ({
  item,
  author,
  posted_at: item,
  kind: { type: 'comment', on, on_title: `Post ${on}`, to: on },
});
const many = (first: number, count: number, on: number, author?: string) =>
  Array.from({ length: count }, (_, index) => comment(first + index, on, author));

/** Answers like the server, and remembers what it was asked. */
function serverWith(items: Named[]) {
  const asked: number[][] = [];
  const ask: AskComments<Named> = (posts, before) => {
    asked.push([...posts]);
    const all = items
      .filter(({ kind }) => kind.type === 'comment' && posts.includes(kind.on))
      .filter(({ item }) => before === null || item < before)
      .sort((a, b) => b.item - a.item);
    const rows = all.slice(0, PAGE);
    return Promise.resolve({ rows, next: all.length > PAGE ? (rows.at(-1)?.item ?? null) : null });
  };
  return { asked, ask };
}

async function read(items: Named[], isOld: (row: Named) => boolean = () => false) {
  const { asked, ask } = serverWith(items);
  const talks = await readTalks([LOUD, QUIET, SILENT], ask, 'dana', isOld);
  if (talks === 'lost') throw new Error(talks);
  return { asked, talks, newest: talks.map(({ on, newest }) => [on, newest.item]) };
}

test('a loud post hides no quiet one', async () => {
  const { asked, newest } = await read([comment(10, QUIET), ...many(11, 250, LOUD)]);
  expect(newest).toEqual([
    [LOUD, 260],
    [QUIET, 10],
  ]);
  expect(asked).toEqual([
    [LOUD, QUIET, SILENT],
    [QUIET, SILENT],
  ]);
});

test('behind a page of her own words it goes on, and what is old has no row', async () => {
  const items = [comment(10, QUIET), ...many(11, 5, LOUD), ...many(20, 60, LOUD, 'dana')];
  expect((await read(items)).newest).toEqual([
    [LOUD, 15],
    [QUIET, 10],
  ]);
  // The same whether it comes on a page with others or not.
  const isOld = ({ item }: Named) => item <= 10;
  expect((await read(items, isOld)).newest).toEqual([[LOUD, 15]]);
  expect((await read(items.slice(0, 6), isOld)).newest).toEqual([[LOUD, 15]]);
});

/** What stands under the head of the Inbox, how many of it are new, and how many wait. */
class Inbox {
  readonly list: Talks<Named> = { shown: null, latest: [] };
  readonly isRead = new Set<number>();
  rows: Named[] = [];
  hasMore = false;
  readonly isNew = ({ item }: Named) => !this.isRead.has(item);

  async hear(items: Named[]): Promise<void> {
    hear(this.list, (await read(items)).talks);
  }

  get followed(): number[] {
    const { shown } = this.list;
    return besides(this.rows, this.hasMore, shown ?? []).map(({ item }) => item);
  }

  private get now(): Named[] {
    return besides(this.rows, this.hasMore, this.list.latest).filter(this.isNew);
  }

  get news(): number[] {
    return this.now.map(({ item }) => item);
  }

  get waiting(): number[] {
    return waitingIn(this.now, this.list).map(({ item }) => item);
  }
}

test('a newer comment waits, takes the place of the old row and counts one', async () => {
  const inbox = new Inbox();
  const items = [comment(10, LOUD), comment(11, QUIET)];
  await inbox.hear(items);
  expect(inbox).toMatchObject({ followed: [11, 10], news: [11, 10], waiting: [] });

  inbox.isRead.add(10);
  await inbox.hear([...items, ...many(12, 3, LOUD)]);
  expect(inbox).toMatchObject({ followed: [11, 10], news: [14, 11], waiting: [14] });
  letIn(inbox.list);
  expect(inbox).toMatchObject({ followed: [14, 11], news: [14, 11], waiting: [] });
  const loud = inbox.list.shown?.find(({ on }) => on === LOUD);
  expect(loud && firstNewIn(loud, inbox.isNew)?.item).toBe(12);
});

test('what the inbox has too stands once and counts once', async () => {
  const inbox = new Inbox();
  inbox.rows = [comment(30, LOUD), comment(20, 9)];
  await inbox.hear([comment(30, LOUD), comment(15, QUIET), comment(25, SILENT)]);
  expect(inbox).toMatchObject({ followed: [25, 15], news: [25, 15] });
  // Below the last row that is loaded there may be others.
  inbox.hasMore = true;
  expect(inbox).toMatchObject({ followed: [25], news: [25] });
});

test('a post she follows no longer stays until she comes back, and does not count', async () => {
  const inbox = new Inbox();
  await inbox.hear([comment(10, LOUD), comment(11, QUIET)]);
  await inbox.hear([comment(11, QUIET)]);
  expect(inbox).toMatchObject({ followed: [11, 10], news: [11], waiting: [] });
  letIn(inbox.list);
  expect(inbox.followed).toEqual([11]);
});
