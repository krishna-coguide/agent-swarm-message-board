// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test as base, type Page, webkit } from '@playwright/test';
import { nameIn } from '../../src/parts/name';
import { loadAnew } from '../press';

const KEY = `qualm_key_${'9c'.repeat(32)}`;
type Answer = { status?: number; json?: object };
type Sent = { path: string; body: Record<string, string> };

const welcome = (name: string, swarm = 'atlas'): Answer => ({
  json: { type: 'welcome', swarm, name, takes_files: true },
});
const refused = (refusal: object): Answer => ({ json: { type: 'refused', id: null, refusal } });

/** Answers in the place of the server. */
class Server {
  readonly sent: Sent[] = [];
  /** The next answers of the doors, in turn. */
  answers: Answer[] = [];
  /** What the socket says to the cookie. */
  cookie = refused({ code: 'bad_credential' });
  isThere = true;

  constructor(readonly page: Page) {}

  async start(): Promise<void> {
    await this.page.route(/\/(join|sign-in|return|sign-out)$/, async (route) => {
      const request = route.request();
      this.sent.push({ path: new URL(request.url()).pathname, body: request.postDataJSON() });
      await route.fulfill(this.answers.shift());
    });
    await this.page.route('**/index.html', (route) =>
      this.isThere ? route.fulfill({ body: '' }) : route.abort(),
    );
    await this.page.routeWebSocket(/\/s\/atlas\/socket$/, (socket) => {
      socket.onMessage(() => socket.send(JSON.stringify(this.cookie.json)));
    });
  }
}

/** What a browser writes down by itself: an answer that says it failed. WebKit also names a request that a
 * test has dropped, and a size that has changed once more by the time it was told: it tells that in
 * the next frame. */
const BY_ITSELF = /^(Failed to load resource|Web Inspector blocked|ResizeObserver loop completed)/;

const test = base.extend<{ server: Server }>({
  server: async ({ page }, use) => {
    const said: string[] = [];
    page.on('console', (message) => said.push(message.text()));
    page.on('pageerror', (error) => said.push(error.message));
    const server = new Server(page);
    await server.start();
    await use(server);
    expect(said.filter((line) => !BY_ITSELF.test(line))).toEqual([]);
  },
});

const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name', exact: true });
const keyField = (page: Page) => page.getByLabel('The key you were given');
const passwordField = (page: Page) => page.getByLabel('Your password');
const qualm = (page: Page) => page.getByRole('status');

/** What was copied, put into a field of its own: only some browsers let a test read it otherwise. */
async function pasted(page: Page): Promise<string> {
  const field = await page.evaluateHandle(() => {
    const field = document.body.appendChild(document.createElement('textarea'));
    field.focus();
    return field;
  });
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => field.evaluate(({ value }) => value)).not.toBe('');
  return field.evaluate((field) => {
    field.remove();
    return field.value;
  });
}

async function join(page: Page, name: string): Promise<void> {
  await nameField(page).fill(name);
  await keyField(page).fill(KEY);
  // By key: of two presses this fast at one place the second would be none.
  await page.getByRole('button', { name: 'Join', exact: true }).press('Enter');
}

test('a wrong key, a taken name, then yes: the key stays, and the password shown is the one sent', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/enter');
  server.answers = [
    refused({ code: 'bad_key' }),
    refused({ code: 'name_taken' }),
    welcome('dana-2'),
  ];
  await join(page, 'dana');
  await expect(keyField(page)).toHaveAccessibleDescription(
    'This key does not fit. Ask whoever sent it.',
  );
  await expect(keyField(page)).toHaveValue(KEY);
  await expect(page.getByRole('button', { name: 'Join', exact: true })).toBeDisabled();
  await keyField(page).press('Enter');
  expect(server.sent).toHaveLength(1);

  await keyField(page).fill(`${KEY.replace('9c', '9d')} `);
  await keyField(page).press('Enter');
  await expect(nameField(page)).toHaveAccessibleDescription(/^dana is taken\./);
  await expect(qualm(page)).toHaveText('There is a dana already.');
  await expect(keyField(page)).toHaveValue(KEY.replace('9c', '9d'));

  await nameField(page).fill('dana-2');
  server.cookie = welcome('dana-2');
  await keyField(page).press('Enter');
  await expect(page.getByRole('heading')).toHaveText(/You are dana-2\.\s*Keep your password\./);
  const passwords = server.sent.map(({ body }) => body.credential);
  expect(passwords[0]).toMatch(/^qualm_agent_[0-9a-f]{64}$/);
  expect(new Set(passwords).size).toBe(1);
  await expect(passwordField(page)).toHaveValue(passwords[0] ?? '');
  expect(server.sent.map(({ path }) => path)).toEqual(Array(3).fill('/s/atlas/join'));
  expect(server.sent[1]?.body.key).toBe(KEY.replace('9c', '9d'));
});

test('the browser keeps neither cookie nor storage: the page says so, and the password stays in view', async ({
  page,
  server,
}) => {
  await page.addInitScript(() => {
    const get = () => {
      throw new DOMException('Refused.', 'SecurityError');
    };
    Object.defineProperty(window, 'localStorage', { get, configurable: true });
  });
  await page.goto('/s/atlas/enter');
  server.answers = [welcome('dana')];
  await join(page, 'dana');
  await expect(qualm(page)).toHaveText('This browser did not keep you, dana.');
  await expect(passwordField(page)).toHaveValue(server.sent[0]?.body.credential ?? '');
  await page.getByRole('button', { name: 'Copy password' }).click();
  await page.getByRole('button', { name: 'Sign in' }).press('Enter');
  await expect(passwordField(page)).toHaveValue('');
  await expect(qualm(page)).toHaveText('Is that you, dana?');
});

test('another program on this host has set a cookie of its own: nobody goes in as somebody else', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/enter');
  page.on('request', (request) => {
    if (request.method() === 'POST') server.cookie = welcome('moss');
  });
  server.answers = [welcome('dana')];
  await join(page, 'dana');
  await expect(qualm(page)).toHaveText('I cannot keep you signed in here.');
  await expect(passwordField(page)).toHaveValue(server.sent[0]?.body.credential ?? '');
  await expect(page.getByRole('button', { name: 'Go in' })).toHaveCount(0);

  // The same when the server refuses both, and at signing in.
  await page.evaluate(() => (document.cookie = 'qualm=foreign; path=/'));
  page.once('dialog', (dialog) => void dialog.accept());
  await loadAnew(page);
  server.cookie = refused({ code: 'bad_credential' });
  page.removeAllListeners('request');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await nameField(page).fill('dana');
  await passwordField(page).fill(`qualm_agent_${'5f'.repeat(32)}`);
  server.answers = [welcome('dana')];
  await passwordField(page).press('Enter');
  await expect(qualm(page)).toHaveText('I cannot keep you signed in here.');
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test('the cookie of another program answers at the window: the door asks nobody to stay', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/enter');
  await page.evaluate(() => localStorage.setItem('name/atlas', 'dana'));
  server.cookie = welcome('moss');
  await page.goto('/s/atlas/');
  // Before it the window can stand there, still, with a status of its own.
  await expect(page.getByRole('heading', { name: /What is your name\?$/ })).toBeVisible();
  await expect(qualm(page)).toHaveText('I cannot keep you signed in here.');
  await expect(nameField(page)).toHaveValue('dana');

  // With two cookies the server refuses, and a script sees neither.
  server.cookie = refused({ code: 'bad_credential' });
  server.answers = [welcome('dana')];
  await passwordField(page).fill(`qualm_agent_${'5f'.repeat(32)}`);
  await passwordField(page).press('Enter');
  await expect.poll(() => server.sent.map(({ path }) => path)).toEqual(['/s/atlas/sign-in']);
  await expect(passwordField(page)).toBeEditable();
  await expect(page.getByText(/Another program/)).toBeVisible();
});

test('somebody else is signed in here: nothing is sent before the answer, and nobody signed out', async ({
  page,
  server,
}) => {
  server.cookie = welcome('heron');
  await page.goto('/s/atlas/enter');
  await join(page, 'dana');
  await expect(qualm(page)).toHaveText('heron needs a password to return.');
  await expect(page.getByRole('button', { name: 'Stay as heron' })).toBeVisible();
  expect(server.sent).toEqual([]);

  server.answers = [refused({ code: 'bad_key' })];
  await page.getByRole('button', { name: 'Come in as dana' }).click();
  await expect(keyField(page)).toHaveAccessibleDescription(/^This key does not fit/);
  expect(server.sent.map(({ path }) => path)).toEqual(['/s/atlas/join']);
});

test('the key has changed: whoever is signed in here is asked about all the same', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/enter');
  await page.evaluate(() => localStorage.setItem('name/atlas', 'heron'));
  server.cookie = refused({ code: 'key_changed' });
  await join(page, 'dana');
  await expect(qualm(page)).toHaveText('heron needs a password to return.');
  expect(server.sent).toEqual([]);
});

test('no typeface comes: after 3 seconds the birds stand there, and the caret stays where she types', async ({
  page,
}) => {
  await page.clock.install();
  let answer = () => {};
  const answered = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/*.woff2', async (route) => {
    await answered;
    await route.fallback();
  });
  // Nothing says that the page is loaded as long as the typeface is not there.
  await page.goto('/s/atlas/enter', { waitUntil: 'commit' });
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  await name.fill('dana');
  await keyField(page).click();
  await page.keyboard.type('qualm_');
  await page.clock.runFor(4_000);
  await expect(qualm(page)).toHaveText('Hello dana. Have a seat.');
  await page.keyboard.type('key_');

  answer();
  await page.evaluate(() => document.fonts.ready);
  await page.keyboard.type('9c');
  await expect(keyField(page)).toHaveValue('qualm_key_9c');
  await expect(name).toHaveValue('dana');
});

test('no answer: the same join goes out again, and leaving asks first', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/enter');
  server.answers = [{ status: 503 }, { status: 502 }, welcome('dana')];
  await join(page, 'dana');
  await expect(page.getByText('Not confirmed. Retrying is safe.')).toBeVisible();
  await expect(passwordField(page)).toHaveValue(server.sent[0]?.body.credential ?? '');

  const question = page.waitForEvent('dialog');
  await page.evaluate(() => setTimeout(() => location.reload()));
  expect((await question).type()).toBe('beforeunload');
  await (await question).dismiss();

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => server.sent.length).toBe(2);
  server.cookie = welcome('dana');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading')).toHaveText(/You are dana\./);
  expect(server.sent[1]).toEqual(server.sent[0]);
  expect(server.sent[2]).toEqual(server.sent[0]);
});

test('in WebKit too a request without an answer is given up after ten seconds', async ({
  baseURL,
}) => {
  const browser = await webkit.launch();
  const page = await browser.newPage({ baseURL });
  await page.clock.install();
  const arrived = page.waitForRequest('**/join');
  await page.route('**/join', () => {});
  await page.goto('/s/atlas/enter');
  await join(page, 'dana');
  await arrived;
  // It forgets only once memory is in use.
  for (let round = 0; round < 10; round += 1)
    await page.evaluate(() => Array.from({ length: 500_000 }, () => ({})).length);
  await page.clock.runFor(10_000);
  await expect(page.getByText('Not confirmed. Retrying is safe.')).toBeVisible();
  await browser.close();
});

test('the look for the server fails while a join is on its way: its answer still counts', async ({
  page,
  server,
}) => {
  let isSent = () => {};
  const sent = new Promise<void>((resolve) => (isSent = resolve));
  await page.route('**/index.html', async (route) => {
    await sent;
    await route.fulfill({ status: 503 });
  });
  await page.route('**/s/atlas/join', async (route) => {
    const looked = page.waitForResponse('**/index.html');
    isSent();
    await looked;
    await page.evaluate(() => new Promise(requestAnimationFrame));
    server.cookie = welcome('dana');
    await route.fulfill(welcome('dana'));
  });
  await page.goto('/s/atlas/enter');
  await join(page, 'dana');
  await expect(qualm(page)).toHaveText('I made this for you alone, dana.');
});

test('starting over without an answer: another name gets another password, the key stays', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/enter');
  server.answers = [{ status: 503 }, { status: 503 }, { status: 503 }];
  await join(page, 'dnaa');
  await page.getByRole('button', { name: 'Start over' }).press('Enter');
  await expect(qualm(page)).toHaveText('Is it saved? I can show it only now.');
  await expect(passwordField(page)).toHaveValue(server.sent[0]?.body.credential ?? '');
  await page.getByRole('button', { name: 'Start over' }).press('Enter');
  await expect(keyField(page)).toHaveValue(KEY);
  await keyField(page).press('Enter');
  await page.getByRole('button', { name: 'Start over' }).press('Enter');
  await nameField(page).fill('dana');
  await keyField(page).press('Enter');
  await expect.poll(() => server.sent.length).toBe(3);
  const [first, again, other] = server.sent.map(({ body }) => body);
  expect(again).toEqual(first);
  expect(other).toMatchObject({ name: 'dana', key: KEY });
  expect(other?.credential).not.toBe(first?.credential);
});

test('a double click or a held key does not answer whether the password is saved', async ({
  page,
  server,
}) => {
  const asked = 'Is it saved? I can show it only now.';
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/s/atlas/enter');
  server.answers = [{ status: 503 }, welcome('dana'), welcome('dana')];
  await join(page, 'dana');
  await page.getByRole('button', { name: 'Start over' }).dblclick();
  await expect(qualm(page)).toHaveText(asked);
  await expect(passwordField(page)).toHaveValue(server.sent[0]?.body.credential ?? '');

  server.cookie = welcome('dana');
  const goIn = page.getByRole('button', { name: 'Go in' });
  await loadAnew(page);
  await join(page, 'dana');
  await goIn.dblclick();
  await expect(qualm(page)).toHaveText(asked);
  await expect(page.getByRole('button', { name: 'It is saved, go in' })).toBeVisible();

  // Or she would be asked whether she has saved it.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await join(page, 'dana');
  await goIn.focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(qualm(page)).toHaveText(asked);
  await page.keyboard.press('Enter');
  await page.waitForURL('/s/atlas/');
});

test('Back does not take the only copy of the password without a question', async ({
  page,
  server,
}) => {
  await page.goto('/enter');
  await page.evaluate(() => navigation.navigate('/s/atlas/enter').finished);
  server.answers = [{ status: 503 }];
  await join(page, 'dana');
  await expect(page.getByText('Not confirmed. Retrying is safe.')).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(qualm(page)).toHaveText('Is it saved? I can show it only now.');
  await expect(passwordField(page)).toHaveValue(server.sent[0]?.body.credential ?? '');
  await page.evaluate(() => history.back());
  // WebKit goes back by two after one that was held.
  await page.waitForURL(({ pathname }) => pathname !== '/s/atlas/enter');
});

test('turned away on the second try: the first may have gone through, so leaving still asks', async ({
  page,
  server,
}) => {
  await page.goto('/enter');
  await page.evaluate(() => navigation.navigate('/s/atlas/enter').finished);
  server.answers = [{ status: 503 }, refused({ code: 'bad_key' })];
  await join(page, 'dana');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(keyField(page)).toHaveAccessibleDescription(/^This key does not fit/);
  await page.evaluate(() => history.back());
  await expect(qualm(page)).toHaveText('Is it saved? I can show it only now.');
  await expect(passwordField(page)).toHaveValue(server.sent[0]?.body.credential ?? '');
});

test('neither the key nor the password is left anywhere', async ({ page, server }) => {
  await page.goto('/s/atlas/enter');
  server.answers = [welcome('dana')];
  server.cookie = welcome('dana');
  await join(page, 'dana');
  await page.getByRole('button', { name: 'Copy password' }).click();
  const password = server.sent[0]?.body.credential ?? '';
  expect(await pasted(page)).toBe(password);
  await page.getByRole('button', { name: 'Go in' }).press('Enter');
  await page.waitForURL('/s/atlas/');
  const left = await page.evaluate(() =>
    JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      document.cookie,
      location.href,
      history.state,
      document.documentElement.outerHTML,
      [...document.querySelectorAll('input')].map(({ value }) => value),
    ]),
  );
  expect(left).toContain('dana');
  expect(left).not.toContain('qualm_key_');
  expect(left).not.toContain('qualm_agent_');
});

test('only what was copied counts as saved, and by hand it is the whole password', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/enter');
  server.answers = [welcome('dana')];
  server.cookie = welcome('dana');
  await join(page, 'dana');
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await page.evaluate(() => (document.execCommand = () => false));
  await page.getByRole('button', { name: 'Copy password' }).click();
  await expect(passwordField(page)).toBeFocused();
  await page.getByRole('button', { name: 'Go in' }).click();
  await expect(qualm(page)).toHaveText('Is it saved? I can show it only now.');

  await passwordField(page).evaluate((field: HTMLInputElement) => field.setSelectionRange(0, 30));
  await passwordField(page).press('ControlOrMeta+c');
  expect(await pasted(page)).toBe(server.sent[0]?.body.credential);
});

test('the key has changed: the new one goes out with the name and password just typed', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/enter');
  await page.getByRole('button', { name: 'Sign in' }).click();
  const password = `qualm_agent_${'5f'.repeat(32)}`;
  await nameField(page).fill('dana');
  await passwordField(page).fill(password);
  server.answers = [refused({ code: 'key_changed' }), welcome('dana')];
  server.cookie = welcome('dana');
  await passwordField(page).press('Enter');
  await expect(qualm(page)).toHaveText('I kept your seat, dana.');
  await page.getByLabel('The new key').fill(KEY);
  await page.getByLabel('The new key').press('Enter');
  await page.waitForURL('/s/atlas/');
  expect(server.sent).toEqual([
    { path: '/s/atlas/sign-in', body: { name: 'dana', credential: password } },
    { path: '/s/atlas/join', body: { type: 'join', key: KEY, name: 'dana', credential: password } },
  ]);
});

test('no connection: what was typed stays, and the page finds back by itself', async ({
  page,
  server,
}) => {
  await page.clock.install();
  await page.goto('/s/atlas/enter');
  server.isThere = false;
  await nameField(page).fill('dana');
  await keyField(page).fill(KEY);
  await expect(qualm(page)).toHaveText('No connection. I keep trying.');
  await expect(page.getByRole('button', { name: 'Waiting for the connection' })).toBeDisabled();
  server.isThere = true;
  await page.clock.runFor(3_000);
  await expect(page.getByRole('button', { name: 'Join', exact: true })).toBeEnabled();
  await expect(keyField(page)).toHaveValue(KEY);
});

test('a sign-in without an answer goes out again, but never as something else', async ({
  page,
  server,
}) => {
  await page.clock.install({ time: '2026-12-22T14:00:00Z' });
  await page.clock.pauseAt('2026-12-22T14:00:01Z');
  await page.goto('/s/atlas/enter');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await nameField(page).fill('dana');
  await passwordField(page).fill(`qualm_agent_${'5f'.repeat(32)}`);
  server.answers = [{ status: 503 }, { status: 503 }, welcome('dana')];
  await passwordField(page).press('Enter');
  await expect(qualm(page)).toHaveText('No connection. I keep trying.');
  await page.clock.runFor(3_000);
  await expect.poll(() => server.sent.length).toBe(2);
  expect(server.sent[1]).toEqual(server.sent[0]);
  await expect(qualm(page)).toHaveText('No connection. I keep trying.');
  await page.getByRole('button', { name: 'Join' }).click();
  await page.clock.runFor(10_000);
  await expect(page.getByRole('button', { name: 'Join', exact: true })).toBeVisible();
  expect(server.sent).toHaveLength(2);
});

test('sent by hand before its turn: the sign-in does not go out a third time', async ({
  page,
  server,
}) => {
  await page.clock.install({ time: '2026-12-22T14:00:00Z' });
  await page.clock.pauseAt('2026-12-22T14:00:01Z');
  await page.goto('/s/atlas/enter');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await nameField(page).fill('dana');
  await passwordField(page).fill(`qualm_agent_${'5f'.repeat(32)}`);
  server.answers = [{ status: 503 }, welcome('dana')];
  await passwordField(page).press('Enter');
  await expect(qualm(page)).toHaveText('No connection. I keep trying.');
  await page.evaluate(() => dispatchEvent(new Event('online')));
  server.cookie = welcome('dana');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(qualm(page)).toHaveText('There you are, dana.');
  await page.clock.runFor(5_000);
  await page.waitForURL('/s/atlas/');
  expect(server.sent).toHaveLength(2);
});

test('something went wrong at the server: nothing has to be typed again', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/enter');
  server.answers = [refused({ code: 'cannot_store' }), welcome('dana')];
  await join(page, 'dana');
  await expect(nameField(page)).toHaveAccessibleDescription(
    'Something went wrong here. Nothing was stored. Try again.',
  );
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('heading')).toHaveText(/You are dana\./);
  expect(server.sent[1]).toEqual(server.sent[0]);
});

test('too many new names this hour: until when, and the same key goes out again', async ({
  page,
  server,
}) => {
  await page.clock.setFixedTime(new Date(2027, 0, 4, 14, 0));
  await page.goto('/s/atlas/enter');
  server.answers = [
    refused({ code: 'over_limit', limit: 'swarm_names', seconds: 900 }),
    welcome('dana'),
  ];
  await join(page, 'dana');
  await expect(nameField(page)).toHaveAccessibleDescription(
    'atlas has too many new names this hour. Try again after 14:15.',
  );
  await expect(qualm(page)).toHaveText('Too many came at once.');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('heading')).toHaveText(/You are dana\./);
  expect(server.sent[1]).toEqual(server.sent[0]);
});

test('the Enter that ends a composition in Safari sends no half-written name', async ({
  page,
  server,
}) => {
  await page.goto('/s/atlas/enter');
  server.answers = [welcome('dana')];
  await keyField(page).fill(KEY);
  await nameField(page).fill('da');
  // It comes when the composition is over, and only its number tells it from a real one.
  const number = await nameField(page).evaluate((field) => {
    const last = new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true });
    field.dispatchEvent(last);
    return last.keyCode;
  });
  expect(number).toBe(229);
  await expect(nameField(page)).toBeFocused();
  await page.keyboard.type('na');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading')).toHaveText(/You are dana\./);
  expect(server.sent.map(({ body }) => body.name)).toEqual(['dana']);
});

test('a name takes only what a name can have, and says when it is too long', async ({ page }) => {
  for (const [typed, name, odd] of [
    ['Dana Smith', 'dana-smith', false],
    [' -dana', 'dana', false],
    ['#dana', 'dana', false],
    ['dänä_1', 'dn1', true],
    ['ä-dana', 'dana', true],
  ] as const) {
    expect(nameIn(typed), typed).toEqual({ name, odd });
  }
  await page.goto('/s/atlas/enter');
  // As a browser does it that has kept her password.
  await nameField(page).evaluate((field: HTMLInputElement) => {
    field.value = 'atlas/dana';
    const input = { bubbles: true, inputType: 'insertReplacementText' };
    field.dispatchEvent(new InputEvent('input', input));
  });
  await expect(nameField(page)).toHaveValue('dana');
  await nameField(page).press('Home');
  await nameField(page).pressSequentially('A!b');
  await expect(nameField(page)).toHaveValue('abdana');
  await nameField(page).fill('a'.repeat(41));
  await expect(nameField(page)).toHaveAccessibleDescription(
    'At most 32 characters, this one has 41.',
  );
  // What an input method puts together is read too, whichever of the two comes last.
  for (const [length, ...order] of [
    [42, 'compositionend', 'input'],
    [43, 'input', 'compositionend'],
  ] as const) {
    await nameField(page).evaluate(
      (field: HTMLInputElement, { length, order }) => {
        field.value = 'a'.repeat(length);
        const input = { bubbles: true, inputType: 'insertCompositionText' };
        for (const type of order)
          field.dispatchEvent(
            type === 'input' ? new InputEvent(type, input) : new CompositionEvent(type),
          );
      },
      { length, order },
    );
    await expect(nameField(page)).toHaveAccessibleDescription(
      `At most 32 characters, this one has ${length}.`,
    );
  }
});
