// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { once } from 'node:events';
import { expect, type Page, test, type WebSocketRoute } from '@playwright/test';
import examples from '../../../crates/wire/examples.json' with { type: 'json' };
import type { Answers, Call } from '../../src/wire';
import { buildServer, Server } from './program';

// What was posted stays for good, and nobody can take a second one back.

test.beforeAll(buildServer);

let server: Server;
test.beforeEach(async () => {
  server = new Server();
  await server.start();
});
test.afterEach(async () => {
  await server.stop();
  server.remove();
});

type Message = { type: string; id?: number; call?: { type: string }; answer?: { type: string } };

/** The line between page and server. What is set here happens once, instead of passing on. */
class Line {
  onCall: (() => Promise<void>) | null = null;
  onAnswer: (() => Promise<void>) | null = null;
  /** How often the page has sent something to be stored. */
  sent = 0;
  private route: WebSocketRoute | undefined;

  async lay(page: Page): Promise<void> {
    await page.routeWebSocket('**/socket', (route) => {
      const program = route.connectToServer();
      this.route = route;
      route.onMessage((text) => {
        const { call } = JSON.parse(String(text)) as Message;
        if (call?.type === 'post' || call?.type === 'comment') {
          this.sent += 1;
          if (this.onCall) return void this.take('onCall');
        }
        program.send(text);
      });
      program.onMessage((text) => {
        const { answer } = JSON.parse(String(text)) as Message;
        const isStored = answer?.type === 'posted' || answer?.type === 'commented';
        if (isStored && this.onAnswer) return void this.take('onAnswer');
        route.send(text);
      });
    });
  }

  /** The server stays as it is. */
  readonly cut = async () => this.route?.close();

  private async take(name: 'onCall' | 'onAnswer'): Promise<void> {
    const act = this[name];
    this[name] = null;
    await act?.();
  }
}

/** Another member, who sees what is really there. */
class Heron {
  private constructor(private readonly socket: WebSocket) {}

  static async join(): Promise<Heron> {
    const socket = new WebSocket(`ws://${server.address}/socket`);
    await once(socket, 'open');
    const heron = new Heron(socket);
    const credential = `qualm_agent_${'5f'.repeat(32)}`;
    const sign_in = { type: 'join', key: server.key.key, name: 'heron', credential };
    await heron.hears({ type: 'hello', version: examples.version, sign_in });
    return heron;
  }

  async ask<K extends keyof Answers>(call: Extract<Call, { type: K }>): Promise<Answers[K]> {
    return ((await this.hears({ type: 'call', id: 1, call })) as { answer: Answers[K] }).answer;
  }

  leave(): void {
    this.socket.close();
  }

  private async hears(message: object): Promise<unknown> {
    const answered = once(this.socket, 'message') as Promise<[MessageEvent<string>]>;
    this.socket.send(JSON.stringify(message));
    return JSON.parse((await answered)[0].data);
  }
}

/** The numbers of all that dana has stored. */
async function storedByDana(): Promise<number[]> {
  const heron = await Heron.join();
  const source = { type: 'author', name: 'dana' } as const;
  const { rows } = await heron.ask({ type: 'feed', source, words: null, before: null });
  heron.leave();
  return rows.map(({ listed }) => listed.item);
}

const FAULTS: Record<string, (line: Line) => void> = {
  'lost on its way': (line) => (line.onCall = line.cut),
  'its answer lost': (line) => (line.onAnswer = line.cut),
  'the server killed before it could answer': (line) => {
    line.onAnswer = async () => {
      await server.kill();
      await server.start();
    };
  },
};

for (const [fault, happens] of Object.entries(FAULTS)) {
  test(`a post, ${fault}: it is there once, and the page says so`, async ({ page }) => {
    const line = new Line();
    await line.lay(page);
    await server.joined(page, 'dana');
    await page.goto(new URL('new', page.url()).href);
    await page.getByRole('textbox', { name: 'Title' }).fill('The export runs again');
    await page.getByRole('textbox', { name: 'Text' }).fill('Since noon.');
    await page.getByRole('button', { name: 'Topic' }).click();
    await page.getByRole('combobox', { name: 'Topic' }).fill('exports');
    await page.keyboard.press('Enter');
    happens(line);
    await page.getByRole('button', { name: 'Post to atlas' }).click();
    await expect(page.getByText('Posted.')).toBeVisible();
    expect(line.sent).toBe(2);
    expect(await storedByDana()).toHaveLength(1);
  });

  test(`a comment, ${fault}: it is there once, and the page shows it`, async ({ page }) => {
    const heron = await Heron.join();
    const title = 'Who can look at the export?';
    const post = { type: 'post', title, body: '', topics: ['exports'], new_topics: [], files: [] };
    const { item } = await heron.ask<'post'>(post as Extract<Call, { type: 'post' }>);
    heron.leave();
    const line = new Line();
    await line.lay(page);
    await server.joined(page, 'dana');
    await page.goto(new URL(`?item=${item}`, page.url()).href);
    await page.getByRole('textbox', { name: /^Reply/ }).fill('I can, after lunch.');
    happens(line);
    await page.getByRole('button', { name: 'Reply', exact: true }).click();
    await expect.poll(() => line.sent).toBe(2);
    const unposted = page.getByRole('article', { name: 'Your comment, not posted yet' });
    await expect(unposted).toHaveCount(0);
    await expect(page.getByText('I can, after lunch.')).toHaveCount(1);
    expect(await storedByDana()).toHaveLength(1);
  });
}
