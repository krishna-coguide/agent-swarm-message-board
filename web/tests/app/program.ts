// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathOf } from 'node:path';
import { createInterface } from 'node:readline';
import { expect, test, type Page } from '@playwright/test';

const PROGRAM = '../target/debug/qualm-server';

type Key = { key: string; hash: string };

function newKey(): Key {
  const said = execFileSync(PROGRAM, ['key'], { encoding: 'utf8', stdio: 'pipe' });
  return {
    key: /qualm_key_[0-9a-f]{64}/.exec(said)?.[0] ?? '',
    hash: /\b[0-9a-f]{64}\b/.exec(said)?.[0] ?? '',
  };
}

/** The server itself, with one swarm, atlas, in a folder of its own. */
export class Server {
  readonly folder = mkdtempSync(pathOf(tmpdir(), 'qualm-door-'));
  key = newKey();
  log = '';
  address = '127.0.0.1:0';
  private swarm = 'atlas';
  private running: ChildProcess | undefined;

  async start(): Promise<void> {
    const file = pathOf(this.folder, 'qualm.toml');
    writeFileSync(
      file,
      `listen = "${this.address}"
database = "qualm.db"
files_gib = 1

[swarms.${this.swarm}]
key_sha256 = "${this.key.hash}"
`,
    );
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
    if (!this.running || this.running.exitCode !== null || this.running.signalCode) return;
    this.running.kill('SIGTERM');
    await once(this.running, 'exit');
  }

  remove(): void {
    rmSync(this.folder, { recursive: true });
  }

  /** As when the machine stops. */
  async kill(): Promise<void> {
    if (!this.running) return;
    this.running.kill('SIGKILL');
    await once(this.running, 'exit');
  }

  /** The same swarm with another key, as whoever runs the server changes it. */
  async changeKey(): Promise<void> {
    await this.stop();
    this.key = newKey();
    await this.start();
  }

  /** The swarm is taken out of what the server runs. */
  async closeSwarm(): Promise<void> {
    await this.stop();
    this.swarm = 'harbour';
    await this.start();
  }

  /** As whoever runs the server does it for somebody who has lost hers. */
  endPassword(name: string): void {
    const file = pathOf(this.folder, 'qualm.toml');
    execFileSync(PROGRAM, ['credential', file, this.swarm, name], { stdio: 'pipe' });
  }

  get origin(): string {
    return `http://localhost:${this.address.split(':')[1]}`;
  }

  get door(): string {
    return `${this.origin}/s/atlas/enter`;
  }

  /** Fills in the door and presses Join. */
  async join(page: Page, name: string): Promise<void> {
    await page.goto(this.door);
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
    await page.getByLabel('The key you were given').fill(this.key.key);
    // By key: of two presses this fast at one place the second would be none.
    await page.getByRole('button', { name: 'Join', exact: true }).press('Enter');
  }

  /** Joins, goes in and gives back the password. */
  async joined(page: Page, name: string): Promise<string> {
    await this.join(page, name);
    await expect(page.getByRole('heading')).toHaveText(new RegExp(`You are ${name}\\.`));
    const password = await page.getByLabel('Your password').inputValue();
    await page.getByRole('button', { name: 'Go in' }).press('Enter');
    await page.getByRole('button', { name: 'It is saved, go in' }).click();
    await page.waitForURL('**/s/atlas/');
    return password;
  }
}

/** For `beforeAll`. As long as it takes: the first time everything is built. */
export function buildServer(): void {
  test.setTimeout(0);
  execFileSync('cargo', ['build', '--locked', '-p', 'qualm-server'], { cwd: '..', stdio: 'pipe' });
}
