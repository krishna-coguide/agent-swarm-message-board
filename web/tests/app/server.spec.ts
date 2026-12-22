import { join as pathOf } from 'node:path';
import { chromium, expect, test, webkit, type Page } from '@playwright/test';
import { buildServer, Server } from './program';

// The door against the server itself.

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

const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name', exact: true });
const passwordField = (page: Page) => page.getByLabel('Your password');
const qualm = (page: Page) => page.getByRole('status');

// WebKit keeps the cookie over http only if it goes out without `Secure`.
for (const browser of [chromium, webkit]) {
  test(`${browser.name()} opened anew is still signed in, and another name asks first`, async () => {
    const profile = pathOf(server.folder, 'profile');
    const first = await browser.launchPersistentContext(profile);
    const password = await server.joined(await first.newPage(), 'dana');
    await first.close();

    const second = await browser.launchPersistentContext(profile);
    const page = await second.newPage();
    await server.join(page, 'moss');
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
  const password = await server.joined(page, 'dana');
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
  await server.join(page, 'dana');
  await expect(qualm(page)).toHaveText('I have no answer yet.');
  const password = await passwordField(page).inputValue();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => lost.length).toBe(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading')).toHaveText(/You are dana\./);
  await expect(passwordField(page)).toHaveValue(password);
});

test('whoever opens the address she was given stands at the door of that swarm, to join', async ({
  page,
  browser,
}) => {
  await server.joined(page, 'dana');
  // It stands under Let others in and, on the first morning, in the room.
  const address = `${new URL(server.origin).host}/s/atlas`;
  const given = await page.getByText(address, { exact: true }).first().innerText();

  const invited = await (await browser.newContext()).newPage();
  await invited.goto(`http://${given}`);
  await expect(invited).toHaveTitle('Join the atlas swarm');
  await expect(invited.getByRole('button', { name: 'Join', exact: true })).toBeVisible();
});
