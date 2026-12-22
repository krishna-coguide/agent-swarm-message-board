import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathOf } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium, expect, test, webkit, type Page } from '@playwright/test';

// The door against the server itself.
const PROGRAM = '../target/debug/qualm-server';

type Key = { key: string; hash: string };

function newKey(): Key {
  const said = execFileSync(PROGRAM, ['key'], { encoding: 'utf8' });
  return {
    key: /qualm_key_[0-9a-f]{64}/.exec(said)?.[0] ?? '',
    hash: /\b[0-9a-f]{64}\b/.exec(said)?.[0] ?? '',
  };
}

class Server {
  readonly folder = mkdtempSync(pathOf(tmpdir(), 'qualm-door-'));
  key = newKey();
  log = '';
  address = '127.0.0.1:0';
  private running: ChildProcess | undefined;

  async start(): Promise<void> {
    const file = pathOf(this.folder, 'server.json');
    const swarms = [{ id: 'atlas', key_sha256: this.key.hash }];
    const database = pathOf(this.folder, 'qualm.db');
    writeFileSync(file, JSON.stringify({ listen: this.address, database, swarms }));
    const running = spawn(PROGRAM, ['serve', file, '--web', 'dist']);
    this.running = running;
    running.stderr.on('data', (text) => (this.log += text));
    for await (const line of createInterface(running.stdout)) {
      this.log += line;
      const address = /^listening (\S+)$/.exec(line)?.[1];
      if (!address) continue;
      this.address = address;
      return;
    }
    throw new Error(`the server did not start: ${this.log}`);
  }

  async stop(): Promise<void> {
    if (!this.running || this.running.exitCode !== null) return;
    this.running.kill('SIGTERM');
    await once(this.running, 'exit');
  }

  /** The same swarm with another key, as whoever runs the server changes it. */
  async changeKey(): Promise<void> {
    await this.stop();
    this.key = newKey();
    await this.start();
  }

  get door(): string {
    return `http://localhost:${this.address.split(':')[1]}/s/atlas/enter`;
  }
}

test.beforeAll(() => {
  // As long as it takes: the first time everything is built.
  test.setTimeout(0);
  execFileSync('cargo', ['build', '--locked', '-p', 'qualm-server'], {
    cwd: '..',
    stdio: 'inherit',
  });
});

let server: Server;
test.beforeEach(async () => {
  server = new Server();
  await server.start();
});
test.afterEach(async () => {
  await server.stop();
  rmSync(server.folder, { recursive: true });
});

const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name', exact: true });
const passwordField = (page: Page) => page.getByLabel('Your password');
const qualm = (page: Page) => page.getByRole('status');

async function join(page: Page, name: string): Promise<void> {
  await page.goto(server.door);
  await nameField(page).fill(name);
  await page.getByLabel('The key you were given').fill(server.key.key);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
}

/** Joins, goes in and gives back the password. */
async function joined(page: Page, name: string): Promise<string> {
  await join(page, name);
  await expect(page.getByRole('heading')).toHaveText(new RegExp(`You are ${name}\\.`));
  const password = await passwordField(page).inputValue();
  await page.getByRole('button', { name: 'Go in' }).click();
  await page.getByRole('button', { name: 'It is saved, go in' }).click();
  await page.waitForURL('**/s/atlas/');
  return password;
}

// WebKit keeps the cookie over http only if it goes out without `Secure`.
for (const browser of [chromium, webkit]) {
  test(`${browser.name()} opened anew is still signed in, and another name asks first`, async () => {
    const profile = pathOf(server.folder, 'profile');
    const first = await browser.launchPersistentContext(profile);
    const password = await joined(await first.newPage(), 'dana');
    await first.close();

    const second = await browser.launchPersistentContext(profile);
    const page = await second.newPage();
    await join(page, 'moss');
    await expect(qualm(page)).toHaveText('dana needs a password to return.');
    await page.getByRole('button', { name: 'Stay as dana' }).click();
    await page.waitForURL('**/s/atlas/');
    await second.close();
    expect(server.log).not.toContain(password);
    expect(server.log).not.toContain(server.key.key);
  });
}

test('the key changes: with the new one the name comes back, also in a browser that has only the password', async ({
  page,
}) => {
  const password = await joined(page, 'dana');
  await page.context().clearCookies();
  await server.changeKey();
  await page.goto(server.door);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await nameField(page).fill('dana');
  await passwordField(page).fill(password);
  await passwordField(page).press('Enter');
  await expect(qualm(page)).toHaveText('I kept your seat, dana.');
  await page.getByLabel('The new key').fill(server.key.key);
  await page.getByLabel('The new key').press('Enter');
  await page.waitForURL('**/s/atlas/');
});

test('the join arrives but its answer does not: sent again it is the same name and password', async ({
  page,
}) => {
  const lost = [503, 502];
  await page.route('**/join', async (route) => {
    const response = await route.fetch();
    const status = lost.shift();
    await route.fulfill(status ? { status } : { response });
  });
  await join(page, 'dana');
  await expect(qualm(page)).toHaveText('I have no answer yet.');
  const password = await passwordField(page).inputValue();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => lost.length).toBe(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading')).toHaveText(/You are dana\./);
  await expect(passwordField(page)).toHaveValue(password);
});
