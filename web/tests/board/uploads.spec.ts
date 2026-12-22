// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash } from 'node:crypto';
import { test as base, expect, type Page, type WebSocketRoute } from '@playwright/test';

const PART = 262_144;
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

type Part = { file: string; size: number; from: number; bytes: string };

/** The part of the server that takes files. */
class FileServer {
  readonly files = new Map<string, Buffer>();
  readonly parts: Part[] = [];
  /** Called with each part before it is written. False: the line breaks. */
  onPart: (part: Part) => boolean = () => true;
  /** False: it is written, and the answer gets lost. */
  onAnswer: (part: Part) => boolean = () => true;
  /** It lets nobody in, and says nothing. */
  isSilent = false;
  readonly lines = new Set<WebSocketRoute>();

  constructor(readonly page: Page) {}

  async open(): Promise<void> {
    await this.page.routeWebSocket('**/s/files/socket', (route) => {
      this.lines.add(route);
      route.onClose(() => {
        this.lines.delete(route);
        void route.close();
      });
      route.onMessage((text) => this.hear(route, JSON.parse(String(text))));
    });
    await this.page.goto('/board/');
  }

  private hear(route: WebSocketRoute, message: { type: string; id: number; call: Part }): void {
    const say = (answer: object) => route.send(JSON.stringify(answer));
    if (message.type === 'hello') {
      if (this.isSilent) return;
      say({ type: 'welcome', swarm: 'files', name: 'dana', takes_files: true });
      return;
    }
    if (message.type !== 'call') return;
    const { id, call } = message;
    this.parts.push(call);
    if (!this.onPart(call)) return this.cut(route);
    const has = this.write(call);
    if (!this.onAnswer(call)) return this.cut(route);
    say({ type: 'answer', id, answer: { type: 'has', has } });
  }

  private cut(route: WebSocketRoute): void {
    this.lines.delete(route);
    void route.close();
  }

  private write({ file, size, from, bytes }: Part): number {
    const known = this.files.get(file) ?? Buffer.alloc(0);
    if (from !== known.length || !bytes) return known.length;
    const all = Buffer.concat([known, Buffer.from(bytes, 'base64')]);
    this.files.set(file, all);
    if (all.length < size || sha256(all) === file) return all.length;
    this.files.delete(file);
    return 0;
  }

  /** What the page says of the files of its text. */
  list(): Promise<{ name: string; state: string; sent: number }[]> {
    return this.page.evaluate(() =>
      window.uploads.list.map(({ upload: { name, sent }, state }) => ({ name, state, sent })),
    );
  }

  async states(): Promise<string> {
    return (await this.list()).map(({ name, state }) => `${name} ${state}`).join(', ');
  }

  /** Chooses files of these sizes. Each has other bytes. */
  add(files: Record<string, number>): Promise<string[]> {
    return this.page.evaluate(async (files) => {
      const chosen = Object.entries(files).map(([name, size], at) => {
        const bytes = new Uint8Array(size).map(
          (_, place) => (place * 31 + at + (place >> 8)) % 251,
        );
        return new File([bytes], name);
      });
      const { uploads } = window;
      const names = (await uploads.add(chosen)).map(({ name }) => name);
      uploads.keep([...uploads.list.map(({ upload }) => upload.name), ...names]);
      return names;
    }, files);
  }

  /** As if the text had the lines of these. */
  keep(names: string[]): Promise<void> {
    return this.page.evaluate((names) => window.uploads.keep(names), names);
  }
}

const test = base.extend<{ server: FileServer }>({
  server: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(`error: ${error.message}`));
    const server = new FileServer(page);
    await server.open();
    await use(server);
    expect(problems).toEqual([]);
  },
});

test('a file goes up in parts, whole, and the line is closed after it', async ({ server }) => {
  expect(server.lines.size).toBe(0);
  await server.add({ 'readings.csv': 2 * PART + 5, 'Notes.MarkDown': 7 });
  await expect.poll(() => server.states()).toBe('readings.csv there, Notes.MarkDown there');
  expect(server.parts.map(({ from }) => from)).toEqual([0, PART, 2 * PART, 0]);
  const attached = await server.page.evaluate(() => window.uploads.attached);
  expect(attached.map(({ name, kind }) => [name, kind?.type])).toEqual([
    ['readings.csv', 'other'],
    ['Notes.MarkDown', 'markdown'],
  ]);
  for (const { file } of attached) expect(sha256(server.files.get(file) as Buffer)).toBe(file);
  await expect.poll(() => server.lines.size).toBe(0);
});

test('a line that breaks in the middle goes on where it was', async ({ server }) => {
  await server.page.clock.install();
  let breaks = 2;
  // Once the part is lost, once its answer.
  server.onPart = ({ from }) => from !== PART || breaks !== 2 || !(breaks -= 1);
  server.onAnswer = ({ from }) => from !== 2 * PART || breaks !== 1 || !!(breaks -= 1);
  await server.add({ 'readings.csv': 4 * PART });
  await expect.poll(() => breaks).toBeLessThan(2);
  await expect
    .poll(async () => {
      await server.page.clock.runFor(1000);
      return server.states();
    })
    .toBe('readings.csv there');
  expect(breaks).toBe(0);
  const [[file, bytes]] = [...server.files] as [[string, Buffer]];
  expect(sha256(bytes)).toBe(file);
  // Nothing went up twice but the two that got lost.
  const from = server.parts.map(({ from }) => from / PART);
  expect(from).toEqual([0, 1, 1, 2, 2, 3]);
});

test('what cannot go up says so, and an eleventh goes once there is room', async ({ server }) => {
  const small = Object.fromEntries(Array.from({ length: 11 }, (_, at) => [`${at}.txt`, 9 + at]));
  await server.add(small);
  await expect.poll(async () => (await server.list()).at(-1)?.state).toBe('too_many');
  await server.keep(Object.keys(small).slice(1));
  await expect.poll(async () => (await server.list()).at(-1)?.state).toBe('there');
  await server.keep(['10.txt']);
  await server.add({ 'nothing.txt': 0, 'film.mov': 26_214_401 });
  await expect
    .poll(() => server.states())
    .toBe('10.txt there, nothing.txt empty, film.mov too_large');
  expect(await server.page.evaluate(() => window.uploads.isReady)).toBe(false);
});

test('a server that never gets it right is asked twice and no more', async ({ server }) => {
  // As if the bytes did not fit their hash.
  server.onPart = ({ file, from }) => {
    if (from > 0) server.files.delete(file);
    return true;
  };
  await server.add({ 'notes.md': PART + 9 });
  await expect.poll(() => server.states()).toBe('notes.md failed');
  expect(server.parts.map(({ from }) => from)).toEqual([0, PART, 0, PART]);
});

test('a draft comes back: what is still there counts, and the rest is gone', async ({ server }) => {
  const here = Buffer.from('still here');
  server.files.set(sha256(here), here);
  await server.page.evaluate(
    (kept) => window.openUploads(kept),
    [
      {
        name: 'here.heic',
        size: here.length,
        file: sha256(here),
        kind: { type: 'other' as const },
        remarks: ['photo_may_tell' as const],
      },
      { name: 'gone.txt', size: 4, file: 'a'.repeat(64), kind: null, remarks: [] },
    ],
  );
  await expect.poll(() => server.states()).toBe('here.heic there, gone.txt gone');
  // The page does not have the file, and still says what it said before it was loaded anew.
  const said = await server.page.evaluate(() => {
    const { list, shown } = window.uploads;
    return [list[0]?.upload.remarks, shown.map(({ name, kind }) => [name, kind.type])];
  });
  expect(said).toEqual([['photo_may_tell'], [['here.heic', 'other']]]);
  expect(server.parts.every(({ bytes }) => bytes === '')).toBe(true);
});

test('the page is closed while the first file goes up: each comes back, as one that is gone', async ({
  server,
}) => {
  server.onPart = () => false;
  await server.add({ 'one.txt': 40, 'two.txt': 50, 'nothing.txt': 0 });
  await expect
    .poll(() => server.states())
    .toBe('one.txt sending, two.txt waiting, nothing.txt empty');
  const kept = await server.page.evaluate(() => [...window.draft.files]);
  await server.page.reload();
  server.onPart = () => true;
  await server.page.evaluate((kept) => window.openUploads(kept), kept);
  await expect.poll(() => server.states()).toBe('one.txt gone, two.txt gone, nothing.txt empty');
  await server.page.evaluate(() => {
    window.uploads.again('two.txt', new File(['here it is'], 'two.txt'));
  });
  await expect.poll(() => server.states()).toBe('one.txt gone, two.txt there, nothing.txt empty');
});

test('a line cut and pasted back finds its file, and a new one gets another name', async ({
  server,
}) => {
  await server.add({ 'hours.txt': 40 });
  await expect.poll(() => server.states()).toBe('hours.txt there');
  const { length } = server.parts;
  await server.keep([]);
  expect(await server.states()).toBe('');
  expect(await server.add({ 'hours.txt': 50 })).toEqual(['hours-2.txt']);
  await server.keep(['hours-2.txt', 'hours.txt']);
  await expect.poll(() => server.states()).toBe('hours-2.txt there, hours.txt there');
  expect(server.parts.length).toBe(length + 1);
  await server.keep(['hours.txt']);
  await server.page.evaluate(() => window.uploads.takeOut('hours-2.txt'));
  expect(await server.add({ 'hours.txt': 60 })).toEqual(['hours-2.txt']);
});

test('one that is gone is added again under its name', async ({ server }) => {
  await server.page.evaluate(
    (kept) => window.openUploads(kept),
    [{ name: 'gone.txt', size: 4, file: 'a'.repeat(64), kind: null, remarks: [] }],
  );
  await expect.poll(() => server.states()).toBe('gone.txt gone');
  await server.page.evaluate(() => {
    window.uploads.again('gone.txt', new File(['here it is'], 'another name.txt'));
  });
  await expect.poll(() => server.states()).toBe('gone.txt there');
});

test('what the server has lost meanwhile comes once more for a text on its way', async ({
  server,
}) => {
  const bring = (hashes: string[]) =>
    server.page.evaluate(
      (hashes) => window.uplink.bring(hashes, new AbortController().signal),
      hashes,
    );
  await server.add({ 'one.txt': 40, 'two.txt': 50 });
  await expect.poll(() => server.states()).toBe('one.txt there, two.txt there');
  const hashes = await server.page.evaluate(() => window.uploads.attached.map(({ file }) => file));
  // It is sent, and she has begun another text, whose first file can have the same name.
  await server.page.evaluate(() => window.uploads.startAnew());
  server.files.clear();
  expect(await bring(hashes)).toBe(true);
  expect([...server.files.keys()].sort()).toEqual(hashes.sort());
  expect(await bring(['b'.repeat(64)])).toBe(false);
  expect(await server.add({ 'one.txt': 60 })).toEqual(['one.txt']);
});

test('what comes no more in time is broken off, and the next file goes up', async ({ server }) => {
  await server.add({ 'one.txt': 40 });
  await expect.poll(() => server.states()).toBe('one.txt there');
  await server.page.evaluate(() => {
    window.uploads.startAnew();
  });
  const [hash = ''] = server.files.keys();
  server.files.clear();
  await expect.poll(() => server.lines.size).toBe(0);
  server.isSilent = true;
  const isThere = server.page.evaluate((hash) => {
    const over = new AbortController();
    Object.assign(window, { over });
    return window.uplink.bring([hash], over.signal);
  }, hash);
  await expect.poll(() => server.lines.size).toBe(1);
  await server.page.evaluate(() => (window as unknown as { over: AbortController }).over.abort());
  expect(await isThere).toBe(false);

  server.isSilent = false;
  await server.add({ 'two.txt': 50 });
  await expect.poll(() => server.states()).toBe('two.txt there');
  expect(server.files.has(hash)).toBe(false);
});

test('a refused text comes back with its files, and none of the next one is lost', async ({
  server,
}) => {
  const first = Buffer.from('of the refused text');
  server.files.set(sha256(first), first);
  await server.add({ 'image.png': 40 });
  await expect.poll(() => server.states()).toBe('image.png there');
  const own = await server.page.evaluate(() => window.uploads.attached[0]);
  const known = { kind: null, remarks: [] };
  const kept = { name: 'image.png', size: first.length, file: sha256(first), ...known };
  const body = await server.page.evaluate((kept) => {
    window.draft.body = 'the next\n\n![a till](<image.png>)';
    window.uploads.giveWay(['image.png']);
    window.draft.files = [kept, ...window.draft.files];
    window.uploads.keep(['image.png', 'image-2.png']);
    return window.draft.body;
  }, kept);
  expect(body).toBe('the next\n\n![a till](<image-2.png>)');
  await expect.poll(() => server.states()).toBe('image.png there, image-2.png there');
  expect(await server.page.evaluate(() => window.uploads.attached)).toEqual([
    kept,
    { ...own, name: 'image-2.png' },
  ]);
});

/** 64 wide and 32 high, red at the left and blue at the right, to be turned once to the left, with a
 * place. */
const AVIF = [
  'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAE2bWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAA',
  'AAAAAAAAAAAOcGl0bQAAAAAAAQAAACxpbG9jAAAAAEQAAAIAAQAAAAEAAAHoAAAANAACAAAAAQAAAV4AAACKAAAAQWlpbmYA',
  'AAAAAAIAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAABlpbmZlAgAAAAACAABFeGlmRXhpZgAAAAAaaXJlZgAAAAAAAAAO',
  'Y2RzYwACAAEAAQAAAHRpcHJwAAAAVGlwY28AAAAUaXNwZQAAAAAAAABAAAAAIAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EA',
  'DAAAAAATY29scm5jbHgAAQANAAaAAAAACWlyb3QBAAAAGGlwbWEAAAAAAAAAAQABBQECgwSFAAAAxm1kYXQAAAAGRXhpZgAA',
  'TU0AKgAAAAgAAYglAAQAAAABAAAAGgAAAAAABAABAAIAAAACTgAAAAACAAUAAAADAAAAUAADAAIAAAACRQAAAAAEAAUAAAAD',
  'AAAAaAAAAAAAAAA0AAAAAQAAAB8AAAABAAAADAAAAAEAAAANAAAAAQAAABgAAAABAAAAEgAAAAESAAoJGBU/+0QENBoQMiUV',
  'x4eGZUKKKL5QAAAAx5KuWwW5Ju+ivDkx7sY4dHmXMnajpaoI',
].join('');

test('an AVIF on its side goes up as an upright JPEG without its place', async ({ server }) => {
  const [name] = await server.page.evaluate(async (inBase64) => {
    const bytes = Uint8Array.from(atob(inBase64), (letter) => letter.charCodeAt(0));
    const adding = window.uploads.add([new File([bytes], 'till.avif')]);
    if (window.uploads.adding[0]?.upload.name !== 'till.avif') throw new Error('Nobody waits.');
    const added = await adding;
    window.uploads.keep(added.map(({ name }) => name));
    return added.map(({ name, isPicture }) => `${name} ${isPicture}`);
  }, AVIF);
  expect(name).toBe('till.jpg true');
  await expect.poll(() => server.states()).toBe('till.jpg there');
  const shown = await server.page.evaluate(() => window.uploads.shown.map(({ kind }) => kind));
  expect(shown).toEqual([{ type: 'picture', width: 32, height: 64, moves: false }]);
  const [file] = [...server.files.values()];
  expect(file?.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  expect(file?.includes('Exif')).toBe(false);
  const seen = await server.page.evaluate(
    async (bytes) => {
      const picture = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
      const pen = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
      pen?.drawImage(picture, 0, 0);
      const isBlue = (y: number) => {
        const [red = 0, , blue = 0] = pen?.getImageData(16, y, 1, 1).data ?? [];
        return blue > red;
      };
      return [picture.width, picture.height, isBlue(8), isBlue(56)];
    },
    [...(file ?? [])],
  );
  expect(seen).toEqual([32, 64, true, false]);
});

test('a picture that the others can only save says so', async ({ server }) => {
  const remarks = await server.page.evaluate(async () => {
    const heic = '\0\0\0\x18ftypheic';
    const files = [
      new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' }),
      new File([heic], 'b.heic'),
      // One dot of 2,000 by 2,000: a picture if it stood still.
      new File(
        [
          'GIF89a\xd0\x07\xd0\x07\x80\0\0\0\0\0\xff\xff\xff,\0\0\0\0\x01\0\x01\0\0\x02\x02D\x01\0;',
        ].map((signs) => Uint8Array.from(signs, (sign) => sign.charCodeAt(0))),
        'd.gif',
      ),
    ];
    const added = await window.uploads.add([
      ...files,
      new File(['x'], 'c.csv', { type: 'text/csv' }),
    ]);
    window.uploads.keep(added.map(({ name }) => name));
    return added.map(({ isPicture, remarks }) => [isPicture, ...remarks]);
  });
  expect(remarks).toEqual([
    [false, 'only_saved'],
    [false, 'only_saved'],
    [false, 'too_large'],
    [false],
  ]);
  await expect
    .poll(() => server.states())
    .toBe('a.svg there, b.heic there, d.gif there, c.csv there');
  const heic = await server.page.evaluate(() => window.uploads.list[1]?.upload.remarks);
  expect(heic).toEqual(['photo_may_tell', 'only_saved']);
});

test('a field that is only opened does not write over what another tab has kept', async ({
  server,
}) => {
  const kept = await server.page.evaluate(() => {
    const [here, there] = [window.openBoard(), window.openBoard()];
    const { files } = here.draft(null);
    there.draft(null).body = 'A long evening';
    here.uploads(null).keep(files.map(({ name }) => name));
    here.uploads(null).startAnew();
    return window.openBoard().draft(null).body;
  });
  expect(kept).toBe('A long evening');
});

test('a text that is sent shows its files, and the next one begins without them', async ({
  server,
}) => {
  const said = await server.page.evaluate(async () => {
    const board = window.openBoard();
    const uploads = board.uploads(null);
    const names = (await uploads.add([new File(['7'], 'hours.csv')])).map(({ name }) => name);
    uploads.keep(names);
    while (!uploads.isReady) await new Promise(requestAnimationFrame);
    const about = { title: 'Hours', body: '', topics: ['hours'], new_topics: [] };
    const sent = board.send({ type: 'post', ...about, files: uploads.attached }, null);
    uploads.startAnew();
    const [file] = sent.uploads.list;
    return [
      file?.upload.name,
      file?.state,
      await file?.upload.source?.text(),
      uploads.names.length,
    ];
  });
  expect(said).toEqual(['hours.csv', 'there', '7', 0]);
});
