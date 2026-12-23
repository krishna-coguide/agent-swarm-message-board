// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';
import examples from '../../../crates/wire/examples.json' with { type: 'json' };
import { loadAnew } from '../press';
import { buildServer, Server } from './program';

// A new password for somebody who is signed in, against the server itself.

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

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const newPassword = (page: Page) => page.getByLabel('Your new password');
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
/** By key: it stands where the question was asked, and the second of two presses this fast at one place
 * would be none. In its first half second it takes no key either. */
async function answer(page: Page, name: string): Promise<void> {
  const button = page.getByRole('button', { name, exact: true });
  await expect(button).toHaveCSS('pointer-events', 'auto');
  await button.press('Enter');
}
const window = (page: Page) => page.getByRole('button', { name: 'Settings' });
/** Another tab holds a new password. */
const waits = (page: Page) => page.locator('.rows').getByText('A new password is in another tab.');
const door = (page: Page) => page.getByRole('heading', { name: /What is your name\?$/ });

/** Opens the menu, and has the new password in the hand. */
async function make(page: Page): Promise<string> {
  await press(page, 'Settings');
  await press(page, 'New password');
  await expect(page.getByText('Your password works until you use the new one.')).toBeVisible();
  await answer(page, 'Make a new one');
  await expect(heading(page)).toHaveAccessibleName('A new password. The old one still works.');
  return newPassword(page).inputValue();
}

/** Once the function it gives back is called, the server still takes a new password, and the line breaks
 * before anybody hears of it. Counts from the next loading of the page. */
async function losesAnswers(page: Page): Promise<() => void> {
  let isLost = false;
  await page.routeWebSocket('**/s/atlas/socket', (line) => {
    const program = line.connectToServer();
    line.onMessage((message) => program.send(message));
    program.onMessage((message) => {
      if (isLost && String(message).includes('"swapped"')) void line.close();
      else line.send(message);
    });
  });
  return () => (isLost = true);
}

type HeldLine = {
  letGo: () => void;
  isOpen: () => boolean;
  /** How often a new password was sent. */
  sent: () => number;
};

/** Holds her line back until it is let go. */
async function holdsLine(page: Page): Promise<HeldLine> {
  const { promise: gate, resolve } = Promise.withResolvers<null>();
  let lines = 0;
  let isOpen = false;
  let sent = 0;
  await page.routeWebSocket('**/s/atlas/socket', async (line) => {
    lines += 1;
    const early: (string | Buffer)[] = [];
    let send: (message: string | Buffer) => void = (message) => early.push(message);
    line.onMessage((message) => {
      if (String(message).includes('"swap"')) sent += 1;
      send(message);
    });
    // The first one only asks who is signed in here.
    if (lines > 1) await gate;
    const program = line.connectToServer();
    const isHeld = lines > 1;
    program.onMessage((message) => {
      isOpen ||= isHeld && String(message).includes('"welcome"');
      line.send(message);
    });
    send = (message) => program.send(message);
    early.forEach(send);
  });
  return { letGo: () => resolve(null), isOpen: () => isOpen, sent: () => sent };
}

/** She has not saved her password, is asked about it before her line is open, and asks for a new one at
 * once: half a second later the button would be off until the line is there. */
async function pressesEarly(page: Page): Promise<HeldLine> {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.clock.install();
  await server.join(page, 'dana');
  await expect(heading(page)).toHaveAccessibleName('You are dana. Keep your password.');
  const line = await holdsLine(page);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
  await page.goto(server.door);
  await expect(heading(page)).toHaveText('Did you save your password?');
  await press(page, 'Make a new one');
  await page.clock.resume();
  return line;
}

/** In a browser of her own. The door says what it thinks of the password. */
async function signIn(browser: Browser, password: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${server.door}?back`);
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('dana');
  await page.getByLabel('Your password').fill(password);
  await page.getByLabel('Your password').press('Enter');
  return page;
}

/** Tells whether the door has ever stood in a tab. */
async function watchDoor(context: BrowserContext): Promise<Page[]> {
  const seen: Page[] = [];
  await context.exposeBinding('doorSeen', ({ page }) => void seen.push(page));
  await context.addInitScript(() => {
    const look = () => {
      if (document.querySelector('#name, #key')) void (window as never as Seen).doorSeen();
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true });
  });
  return seen;
}
type Seen = { doorSeen(): Promise<void> };

test('both work until the old one is ended, and then only the new one does', async ({
  page,
  browser,
}) => {
  const said: string[] = [];
  page.on('console', (message) => said.push(message.text()));
  const old = await server.joined(page, 'dana');
  const made = await make(page);
  expect(made).not.toBe(old);
  const other = await signIn(browser, old);
  await expect(window(other)).toBeVisible();

  // Loaded anew it makes no other one, and nothing has happened.
  await loadAnew(page);
  await expect(window(page)).toBeVisible();
  await press(page, 'Settings');
  await press(page, 'New password');
  await expect(page.getByText('If you made one before and never used it')).toBeVisible();
  await answer(page, 'Make a new one');
  const last = await newPassword(page).inputValue();
  expect(last).not.toBe(made);

  await answer(page, 'End the old one');
  await expect(page.getByRole('status')).toHaveText('Is it saved? I can show it only now.');
  await answer(page, 'It is saved, end the old one');
  await expect(heading(page)).toHaveAccessibleName('The old one has ended. Only this one works.');
  await expect(newPassword(page)).toHaveValue(last);
  await expect(door(other)).toBeVisible();
  for (const [password, isGood] of [
    [old, false],
    [made, false],
    [last, true],
  ] as const) {
    const third = await signIn(browser, password);
    if (isGood) await expect(window(third)).toBeVisible();
    else await expect(third.getByRole('status')).toHaveText('I cannot see that it is you.');
  }

  // Nowhere but in the field and the cookie.
  const kept = () =>
    page.evaluate(() =>
      JSON.stringify([
        { ...localStorage },
        { ...sessionStorage },
        history.state,
        document.title,
        location.href,
      ]),
    );
  const everywhere = () => [server.log, ...said].join();
  for (const password of [old, made, last])
    expect((await kept()) + everywhere()).not.toContain(password);
  await answer(page, 'Back to atlas');
  await expect(window(page)).toBeVisible();
  expect(await page.content()).not.toContain(last);
});

test('the line breaks long after "No answer yet": the next press makes a new one', async ({
  page,
}) => {
  await server.joined(page, 'dana');
  await page.clock.install();
  let cut: (() => Promise<void>) | undefined;
  await page.routeWebSocket('**/s/atlas/socket', (line) => {
    const program = line.connectToServer();
    line.onMessage((message) => {
      if (cut || !String(message).includes('"swap"')) program.send(message);
      else cut = () => line.close();
    });
  });
  await page.reload();
  await press(page, 'Settings');
  await press(page, 'New password');
  await answer(page, 'Make a new one');
  await expect.poll(() => cut).toBeDefined();
  await page.clock.runFor(10_000);
  await expect(page.getByText('No answer yet. Your password still works.')).toBeVisible();
  const again = page.waitForEvent('websocket');
  await cut?.();
  await page.clock.runFor(2_000);
  await (await again).waitForEvent('framereceived');
  await answer(page, 'Retry');
  await expect(heading(page)).toHaveAccessibleName('A new password. The old one still works.');
});

test('used elsewhere first: her page goes on by itself, and no tab of hers sees the door', async ({
  page,
  context,
  browser,
}) => {
  await server.joined(page, 'dana');
  const seen = await watchDoor(context);
  const second = await context.newPage();
  await second.goto(`${server.origin}/s/atlas/`);
  await page.goto(`${server.origin}/s/atlas/`);
  const made = await make(page);
  await expect(window(await signIn(browser, made))).toBeVisible();
  await expect(heading(page)).toHaveAccessibleName('The old one has ended. Only this one works.');
  await expect(window(second)).toBeVisible();
  expect(seen).toEqual([]);
});

test('the answer comes late: another tab waits without the door, another browser is there at once', async ({
  page,
  context,
  browser,
}) => {
  const old = await server.joined(page, 'dana');
  const elsewhere = await signIn(browser, old);
  await expect(window(elsewhere)).toBeVisible();
  const seen = await watchDoor(context);
  const second = await context.newPage();
  await second.goto(`${server.origin}/s/atlas/`);
  await page.goto(`${server.origin}/s/atlas/`);
  await make(page);
  await press(page, 'Copy password');
  const held = Promise.withResolvers<null>();
  await page.route('**/sign-in', async (route) => {
    const before = await context.cookies();
    const response = await route.fetch();
    // Playwright gives the browser the new cookie at once. It comes only with the answer.
    await context.addCookies(before);
    await held.promise;
    await route.fulfill({ response });
  });
  await answer(page, 'End the old one');
  await expect(door(elsewhere)).toBeVisible();
  await expect(waits(second)).toBeVisible();
  // The old one has ended by now, and the page does not know it yet.
  await expect(heading(page)).toHaveAccessibleName('The new one works. The old one may, too.');
  await expect(page.getByRole('button', { name: 'End the old one' })).toBeVisible();
  const third = await context.newPage();
  await third.goto(`${server.origin}/s/atlas/`);
  await expect(waits(third)).toBeVisible();
  held.resolve(null);
  await expect(heading(page)).toHaveAccessibleName('The old one has ended. Only this one works.');
  for (const tab of [second, third]) {
    await expect(waits(tab)).toHaveCount(0);
    await expect(window(tab)).toBeVisible();
  }
  expect(seen).toEqual([]);
});

test('the swarm is closed while a tab waits for her new password: it waits no longer', async ({
  page,
  context,
  request,
}) => {
  await server.joined(page, 'dana');
  const second = await context.newPage();
  await second.goto(`${server.origin}/s/atlas/`);
  await make(page);
  await page.route('**/sign-in', async (route) => {
    await request.fetch(route.request());
    await route.fulfill({ status: 503 });
  });
  await press(page, 'Copy password');
  await answer(page, 'End the old one');
  await expect(waits(second)).toBeVisible();
  await server.closeSwarm();
  await page.unroute('**/sign-in');
  await expect(heading(page)).toHaveAccessibleName('This swarm is closed.');
  // Its cookie is the old one, and that is all the server says to it.
  await expect(door(second)).toBeVisible();
});

test('no answer: it says what is certain, asks before she leaves, and goes on by itself', async ({
  page,
}) => {
  await server.joined(page, 'dana');
  await make(page);
  await answer(page, 'End the old one');
  let isLost = true;
  await page.route('**/sign-in', async (route) => {
    // It arrives, and only the answer is lost.
    const response = await route.fetch();
    await route.fulfill(isLost ? { status: 503 } : { response });
  });
  await answer(page, 'It is saved, end the old one');
  await expect(heading(page)).toHaveAccessibleName('The new one works. The old one may, too.');
  const asked = page.waitForEvent('dialog');
  await page.evaluate(() => void setTimeout(() => location.reload()));
  await (await asked).dismiss();
  isLost = false;
  await expect(heading(page)).toHaveAccessibleName('The old one has ended. Only this one works.');
});

test('a newer one was made meanwhile: she reads that this one is worth nothing, and is still in', async ({
  page,
  context,
}) => {
  await server.joined(page, 'dana');
  const second = await context.newPage();
  await second.goto(`${server.origin}/s/atlas/`);
  await make(page);
  await make(second);
  await press(page, 'Copy password');
  await answer(page, 'End the old one');
  await expect(heading(page)).toHaveAccessibleName('This one has ended. A newer one works.');
  await expect(page.getByText('You are still signed in here.')).toContainText(
    'If you saved the newer one, keep it. Making another one ends it.',
  );
  await expect(newPassword(page)).toHaveCount(0);
  await answer(page, 'Back to atlas');
  await expect(window(page)).toBeVisible();

  // The newer one waits to be used, and she may have saved it.
  await press(page, 'Settings');
  await press(page, 'New password');
  await expect(page.getByText('If you made one before and never used it')).toBeVisible();
  // What she has copied is dead, so she is asked.
  await page.reload();
  await expect(heading(page)).toHaveText('Did you save your password?');
});

test('a newer one is used in another tab, and no answer comes: the first one goes at once, and nothing is said that is not certain', async ({
  page,
  context,
  request,
}) => {
  await server.joined(page, 'dana');
  const second = await context.newPage();
  await second.goto(`${server.origin}/s/atlas/`);
  await make(page);
  await make(second);
  let isLost = true;
  await second.route('**/sign-in', async (route) => {
    if (!isLost) return route.continue();
    // It arrives, and the cookie is lost with the answer.
    await request.fetch(route.request());
    await route.fulfill({ status: 503 });
  });
  await press(second, 'Copy password');
  await answer(second, 'End the old one');
  await expect(heading(second)).toHaveAccessibleName('The new one works. The old one may, too.');
  await expect(heading(page)).toHaveAccessibleName('This one has ended. A newer one works.');
  await expect(newPassword(page)).toHaveCount(0);
  await expect(page.getByText('signed in here')).toHaveCount(0);
  for (const name of ['Back to atlas', 'Make a new one'])
    await expect(page.getByRole('button', { name })).toBeDisabled();
  await expect(page.getByText('A new password is in another tab.')).toBeVisible();
  isLost = false;
  // The newer one was used, so there is none to keep.
  await expect(page.getByText('You are still signed in here.')).toHaveText(
    'You are still signed in here.',
  );
  await answer(page, 'Back to atlas');
  await expect(window(page)).toBeVisible();
});

test('loaded anew before the password was saved: she is asked once, also at the door, and can make a new one', async ({
  page,
}) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await server.join(page, 'dana');
  await expect(heading(page)).toHaveAccessibleName('You are dana. Keep your password.');
  await page.reload();
  await expect(heading(page)).toHaveText('Did you save your password?');
  await expect(page.getByLabel(/password$/)).toHaveCount(0);

  // Not answered yet, and asked in the window too.
  await page.goto(`${server.origin}/s/atlas/`);
  await expect(heading(page)).toHaveText('Did you save your password?');
  await answer(page, 'Make a new one');
  await expect(heading(page)).toHaveAccessibleName('A new password. The old one still works.');
  // Back leads into the window, and the question stands as before.
  await page.goBack();
  await expect(window(page)).toBeVisible();
  await page.reload();
  await answer(page, 'Make a new one');
  await expect(heading(page)).toHaveAccessibleName('A new password. The old one still works.');
  await answer(page, 'End the old one');
  await answer(page, 'It is saved, end the old one');
  await expect(heading(page)).toHaveAccessibleName('The old one has ended. Only this one works.');

  // That one was not copied either.
  await page.reload();
  await expect(heading(page)).toHaveText('Did you save your password?');
  await answer(page, 'It is saved, go in');
  await expect(window(page)).toBeVisible();
  await page.goto(server.door);
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeVisible();
});

test('pressed before her line is open: it waits for the line, and then she has the new password', async ({
  page,
}) => {
  const line = await pressesEarly(page);
  await expect(page.getByRole('button', { name: 'Waiting for the connection' })).toBeDisabled();
  line.letGo();
  await expect(heading(page)).toHaveAccessibleName('A new password. The old one still works.');
  expect(line.sent()).toBe(1);
});

test('her line does not come in time: nothing is sent, also not once it is there', async ({
  page,
}) => {
  const line = await pressesEarly(page);
  await page.clock.runFor(10_000);
  await expect(page.getByText('No answer yet. Nothing has changed.')).toBeVisible();
  line.letGo();
  await expect.poll(line.isOpen).toBe(true);
  expect(line.sent()).toBe(0);
  await press(page, 'Retry');
  await expect(heading(page)).toHaveAccessibleName('A new password. The old one still works.');
  expect(line.sent()).toBe(1);
});

test('she goes in while it waits for her line: nothing is sent', async ({ page }) => {
  const line = await pressesEarly(page);
  await press(page, 'It is saved, go in');
  line.letGo();
  await expect(window(page)).toBeVisible();
  // One that went by itself, however late, would be there beside the one that she asks for now.
  await make(page);
  expect(line.sent()).toBe(1);
});

test('her password was ended before her line is open: the door asks for the one that works', async ({
  page,
}) => {
  const line = await pressesEarly(page);
  server.endPassword('dana');
  line.letGo();
  await expect(page.getByLabel('Your password')).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('dana');
  expect(line.sent()).toBe(0);
});

test('somebody else has signed in from another tab: no new password is made for him', async ({
  page,
  context,
}) => {
  // It stood at the door before there was anybody to ask about.
  const other = await context.newPage();
  await other.goto(server.door);
  const line = await pressesEarly(page);
  await other.getByRole('textbox', { name: 'Name', exact: true }).fill('moss');
  await other.getByLabel('The key you were given').fill(server.key.key);
  await press(other, 'Join');
  await press(other, 'Come in as moss');
  await expect(heading(other)).toHaveAccessibleName('You are moss. Keep your password.');
  line.letGo();
  await expect(page.getByText('No answer yet. Nothing has changed.')).toBeVisible();
  expect(line.isOpen()).toBe(true);
  expect(line.sent()).toBe(0);
});

test('she copied one, and made another that she did not copy: she is asked again', async ({
  page,
}) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await server.join(page, 'dana');
  await expect(heading(page)).toHaveAccessibleName('You are dana. Keep your password.');
  await loadAnew(page);
  await answer(page, 'Make a new one');
  await press(page, 'Copy password');
  await answer(page, 'Back to atlas');
  await make(page);
  await answer(page, 'Back to atlas');
  await expect(window(page)).toBeVisible();
  await page.reload();
  await expect(heading(page)).toHaveText('Did you save your password?');
});

test('she can make another only once the line is there', async ({ page }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await server.join(page, 'dana');
  await expect(heading(page)).toHaveAccessibleName('You are dana. Keep your password.');
  const { promise, resolve } = Promise.withResolvers<null>();
  let lines = 0;
  let asked = '';
  await page.routeWebSocket('**/s/atlas/socket', async (line) => {
    // The door asks over the first who is there.
    lines += 1;
    if (lines > 1) await promise;
    const program = line.connectToServer();
    line.onMessage((message) => {
      asked += String(message);
      program.send(message);
    });
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Waiting for the connection' })).toBeDisabled();
  resolve(null);
  await answer(page, 'Make a new one');
  await expect(heading(page)).toHaveAccessibleName('A new password. The old one still works.');
  expect(asked.split('"swap"')).toHaveLength(2);
});

test('she copied one, and the answer to another gets lost: she is asked again', async ({
  page,
}) => {
  await server.joined(page, 'dana');
  await make(page);
  await press(page, 'Copy password');
  const lose = await losesAnswers(page);
  lose();
  await loadAnew(page);
  await press(page, 'Settings');
  await press(page, 'New password');
  await answer(page, 'Make a new one');
  await expect(
    page.getByText('If you made one before and never used it, it may have ended.'),
  ).toBeVisible();
  await press(page, 'Not now');
  await page.reload();
  await expect(heading(page)).toHaveText('Did you save your password?');
});

test('a newer one waits, and the answer to another gets lost: she reads that it may have ended', async ({
  page,
  context,
}) => {
  await server.joined(page, 'dana');
  const second = await context.newPage();
  await second.goto(`${server.origin}/s/atlas/`);
  const lose = await losesAnswers(page);
  await loadAnew(page);
  await make(page);
  await make(second);
  await press(page, 'Copy password');
  await answer(page, 'End the old one');
  await expect(page.getByText('If you saved the newer one, keep it.')).toBeVisible();
  lose();
  await answer(page, 'Make a new one');
  await expect(page.getByText('No answer yet.')).toHaveText(
    'No answer yet. If you saved the newer one, it may have ended.',
  );
});

test('the page goes between the press and the answer: she is asked whether she saved the new one', async ({
  page,
  context,
}) => {
  await server.joined(page, 'dana');
  await make(page);
  await answer(page, 'End the old one');
  const arrived = Promise.withResolvers<null>();
  await page.route('**/sign-in', async (route) => {
    await route.fetch();
    arrived.resolve(null);
  });
  await answer(page, 'It is saved, end the old one');
  await arrived.promise;
  // As in a crash: nobody asks.
  await page.close();
  const next = await context.newPage();
  await next.goto(`${server.origin}/s/atlas/`);
  await expect(heading(next)).toHaveText('Did you save your password?');
});

test('she is asked in two tabs, and answers in one: the other asks no more', async ({
  page,
  context,
}) => {
  await server.join(page, 'dana');
  await expect(heading(page)).toHaveAccessibleName('You are dana. Keep your password.');
  await page.close();
  const [first, second] = [await context.newPage(), await context.newPage()];
  for (const tab of [first, second]) {
    await tab.goto(`${server.origin}/s/atlas/`);
    await expect(heading(tab)).toHaveText('Did you save your password?');
  }
  await answer(first, 'Make a new one');
  await press(first, 'Copy password');
  await answer(first, 'End the old one');
  await expect(heading(first)).toHaveAccessibleName('The old one has ended. Only this one works.');
  await expect(window(second)).toBeVisible();
  await expect(second.getByText('Did you save your password?')).toHaveCount(0);
});

test('ten others take her place while the old one ends: the new password stays in her hand', async ({
  page,
  context,
}) => {
  await server.joined(page, 'dana');
  const others = await context.newPage();
  await others.goto(server.door);
  await make(page);
  await page.route('**/sign-in', async (route) => {
    // The browser has the new cookie, and the page does not know it yet.
    const response = await route.fetch();
    await others.evaluate(async (version) => {
      const open = () =>
        new Promise<WebSocket>((resolve) => {
          const line = new WebSocket('/s/atlas/socket');
          line.onopen = () =>
            line.send(JSON.stringify({ type: 'hello', version, sign_in: { type: 'cookie' } }));
          line.onmessage = ({ data }) => String(data).includes('welcome') && resolve(line);
        });
      const lines = await Promise.all(Array.from({ length: 10 }, open));
      document.addEventListener('click', () => lines.pop()?.close());
    }, examples.version);
    await route.fulfill({ response });
  });
  const made = await newPassword(page).inputValue();
  const refused = Promise.withResolvers<null>();
  page.on('websocket', (line) =>
    line.on('framereceived', ({ payload }) => {
      if (String(payload).includes('over_limit')) refused.resolve(null);
    }),
  );
  await answer(page, 'End the old one');
  await answer(page, 'It is saved, end the old one');
  await refused.promise;
  await expect(heading(page)).toHaveAccessibleName('The old one has ended. Only this one works.');
  await expect(newPassword(page)).toHaveValue(made);
  await press(page, 'Copy password');
  await answer(page, 'Back to atlas');
  await expect(heading(page)).toHaveAccessibleName('This swarm is open ten times as dana.');
  await others.evaluate(() => document.body.click());
  await expect(window(page)).toBeVisible({ timeout: 10_000 });
});
