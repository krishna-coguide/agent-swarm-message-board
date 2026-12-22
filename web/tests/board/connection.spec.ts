// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test, type WebSocketRoute } from '@playwright/test';

import { changePassword } from './server';
import examples from '../../../crates/wire/examples.json' with { type: 'json' };

const HELLO = { type: 'hello', version: examples.version, sign_in: { type: 'cookie' } };
const WELCOME = { type: 'welcome', swarm: 'atlas', name: 'dana', takes_files: true };

/** The server's end. Each connection is one more line. */
class Server {
  readonly lines: { route: WebSocketRoute; got: unknown[] }[] = [];

  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    await this.page.clock.install();
    await this.page.routeWebSocket('**/s/atlas/socket', (route) => {
      const got: unknown[] = [];
      this.lines.push({ route, got });
      route.onMessage((message) => got.push(JSON.parse(String(message))));
    });
    await this.page.goto('/board/');
  }

  say(message: unknown): void {
    this.lines.at(-1)?.route.send(JSON.stringify(message));
  }

  async expectSaid(...said: string[]): Promise<void> {
    await expect.poll(() => this.page.evaluate('said')).toEqual(said);
  }

  /** Waits for the hello on the line with this number, counted from 1. */
  async welcome(line: number): Promise<void> {
    await expect.poll(() => this.lines[line - 1]?.got).toEqual([HELLO]);
    this.say(WELCOME);
  }
}

const base = test.extend<{ server: Server }>({
  server: async ({ page }, use) => {
    const server = new Server(page);
    await server.open();
    await server.welcome(1);
    await server.expectSaid('welcome dana');
    await use(server);
  },
});

base('it answers each sign of life, and connects again after a drop', async ({ page, server }) => {
  server.say({ type: 'beat' });
  await expect.poll(() => server.lines[0]?.got).toEqual([HELLO, { type: 'beat' }]);
  await server.lines[0]?.route.close();
  await server.expectSaid('welcome dana', 'lost');
  await page.clock.runFor(1_000);
  await server.welcome(2);
  await server.expectSaid('welcome dana', 'lost', 'welcome dana');
});

base('a line that is silent for 45 seconds is given up', async ({ page, server }) => {
  await page.clock.runFor(40_000);
  server.say({ type: 'beat' });
  await expect.poll(() => server.lines[0]?.got).toHaveLength(2);
  await page.clock.runFor(40_000);
  expect(server.lines).toHaveLength(1);
  await page.clock.runFor(12_000);
  await server.welcome(2);
  await server.expectSaid('welcome dana', 'lost', 'welcome dana');
});

base('a line without a welcome is given up after ten seconds', async ({ page, server }) => {
  await server.lines[0]?.route.close();
  await server.expectSaid('welcome dana', 'lost');
  await page.clock.runFor(1_000);
  await expect.poll(() => server.lines[1]?.got).toEqual([HELLO]);
  await page.clock.runFor(18_000);
  await server.welcome(3);
});

base('after a sleep somebody who looks does not wait for the clock', async ({ page, server }) => {
  await page.clock.pauseAt(Date.now() + 3_600_000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await server.welcome(2);
});

base('a server that is gone is asked less and less often', async ({ page, server }) => {
  await server.lines[0]?.route.close();
  await page.routeWebSocket('**/s/atlas/socket', (route) => {
    server.lines.push({ route, got: [] });
    void route.close();
  });
  await server.expectSaid('welcome dana', 'lost');
  for (let second = 0; second < 300; second += 1) await page.clock.runFor(1_000);
  expect(server.lines.length).toBeGreaterThan(9);
  expect(server.lines.length).toBeLessThan(28);
});

base(
  'with too many lines in the swarm it waits as long as it is told, and is not shut out',
  async ({ page, server }) => {
    await server.lines[0]?.route.close();
    await page.clock.runFor(1_000);
    await expect.poll(() => server.lines[1]?.got).toEqual([HELLO]);
    const refusal = { code: 'over_limit', limit: 'swarm_connections', seconds: 45 };
    server.say({ type: 'refused', id: null, refusal });
    await page.clock.runFor(44_000);
    // Nor does looking at the page help.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.clock.runFor(900);
    expect(server.lines).toHaveLength(2);
    await page.clock.runFor(3_000);
    await server.welcome(3);
    await server.expectSaid('welcome dana', 'lost', 'welcome dana');
  },
);

base('with ten of her own it asks every five seconds while she looks', async ({ page, server }) => {
  const refusal = { code: 'over_limit', limit: 'connections', seconds: 45 };
  const refuse = async (line: number) => {
    await expect.poll(() => server.lines[line - 1]?.got).toEqual([HELLO]);
    server.say({ type: 'refused', id: null, refusal });
    // It has heard it once the socket is closed.
    await expect.poll(() => closed).toBe(line);
  };
  let closed = 1;
  await page.routeWebSocket('**/s/atlas/socket', (route) => {
    const got: unknown[] = [];
    server.lines.push({ route, got });
    route.onMessage((message) => got.push(JSON.parse(String(message))));
    route.onClose(() => (closed += 1));
  });
  const show = (state: string) =>
    page.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await server.lines[0]?.route.close();
  await server.expectSaid('welcome dana', 'lost');
  await page.clock.runFor(1_000);
  await refuse(2);
  await page.clock.runFor(5_000);
  await show('hidden');
  await refuse(3);
  await page.clock.runFor(44_000);
  expect(server.lines).toHaveLength(3);
  await show('visible');
  await server.welcome(4);
});

base(
  'with another password it waits until no page of this browser changes it, and tries once more',
  async ({ page, server }) => {
    const refused = { type: 'refused', id: null, refusal: { code: 'bad_credential' } };
    const change = await changePassword(page, 'atlas');
    server.say(refused);
    const away = ['welcome dana', 'lost', 'sent away'];
    await server.expectSaid(...away);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.clock.runFor(120_000);
    expect(server.lines).toHaveLength(1);

    await change.end();
    await server.welcome(2);
    await server.expectSaid(...away, 'welcome dana');

    // Nobody changes it now. A line that breaks on this one try is no refusal.
    server.say(refused);
    await expect.poll(() => server.lines[2]?.got).toEqual([HELLO]);
    await server.lines[2]?.route.close();
    await page.clock.runFor(1_000);
    await expect.poll(() => server.lines[3]?.got).toEqual([HELLO]);
    server.say(refused);
    await server.expectSaid(...away, ...away, 'bad_credential');
    await page.clock.runFor(120_000);
    expect(server.lines).toHaveLength(4);
  },
);

base(
  'sent away again after there was no room, it tries once more again',
  async ({ page, server }) => {
    const refused = { type: 'refused', id: null, refusal: { code: 'bad_credential' } };
    const refusal = { code: 'over_limit', limit: 'connections', seconds: 45 };
    server.say(refused);
    await expect.poll(() => server.lines[1]?.got).toEqual([HELLO]);
    server.say({ type: 'refused', id: null, refusal });
    await expect
      .poll(async () => {
        await page.clock.runFor(1_000);
        return server.lines[2]?.got;
      })
      .toEqual([HELLO]);
    server.say(refused);
    await server.welcome(4);
    await server.expectSaid('welcome dana', 'lost', 'sent away', 'sent away', 'welcome dana');
  },
);

for (const [what, message, said] of [
  ['a refusal', { type: 'refused', id: null, refusal: { code: 'key_changed' } }, 'key_changed'],
  ['a message that does not fit', { type: 'new', id: 1 }, 'unexpected'],
  ['another answer than was asked for', { type: 'answer', id: 1, answer: {} }, 'unexpected'],
] as const) {
  base(`${what}: it stops, and does not ask again and again`, async ({ page, server }) => {
    server.say(message);
    const heard = message.type === 'answer' ? ['answer'] : [];
    await server.expectSaid('welcome dana', ...heard, 'lost', said);
    await page.clock.runFor(120_000);
    expect(server.lines).toHaveLength(1);
  });
}
