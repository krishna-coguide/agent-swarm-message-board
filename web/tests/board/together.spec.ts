import { expect, type Page, test as base } from '@playwright/test';
import { changePassword, Server } from './server';

const T = 1_797_000_000;

type Swarms = { platform: Server; support: Server };

const test = base.extend<{ swarms: Swarms }>({
  swarms: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    const swarms = { platform: new Server('platform'), support: new Server('support') };
    for (const server of Object.values(swarms)) await server.open(page);
    // Nobody is late because the machine is slow: time goes on only where a test lets it.
    await page.clock.install({ time: '2026-12-22T14:00:00Z' });
    await page.clock.pauseAt('2026-12-22T14:00:01Z');
    await page.addInitScript(() => {
      if (localStorage.getItem('name/platform')) return;
      localStorage.setItem('last', 'platform');
      localStorage.setItem('name/platform', 'dana');
      localStorage.setItem('name/support', 'dana');
    });
    await use(swarms);
    expect(problems).toEqual([]);
  },
});

/** A swarm gives out its own numbers, but the time is the same in all. */
const post = (server: Server, author: string, title: string, at: number) =>
  server.store(author, null, title, undefined, at);

const rows = (page: Page) => page.getByRole('list', { name: 'Posts' }).getByRole('listitem');
const silent = (page: Page) => page.getByRole('list', { name: 'Silent' }).getByRole('listitem');
const posts = (page: Page) => rows(page).getByTestId('text');
const feeds = ({ calls }: Server) => calls.filter(({ type }) => type === 'feed').length;
/** The page has noticed it, and tries again only when time goes on. */
async function cutOff(page: Page, server: Server): Promise<void> {
  await server.cut();
  await expect(silent(page)).toHaveText(/: unreached/);
}
/** A line that has broken, or a swarm that does not answer: the page has waited long enough. */
const waitOnce = (page: Page) => page.clock.runFor(1_000);
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test('two swarms stand in one list, and letting in opens neither', async ({ page, swarms }) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  post(platform, 'heron', 'Night shift', T + 20);
  await page.goto('/together/');
  await expect(posts(page)).toHaveText([
    'Night shift in platform',
    'Promises in support',
    'Refunds fail in platform',
  ]);
  post(support, 'mail-desk', 'One more', T + 30);
  await press(page, '1 new');
  await expect(posts(page).first()).toHaveText('One more in support');
  await expect(page.getByText('support: 1')).toBeVisible();
});

test('the number at a swarm: what came since it was open, not her own, not what she read', async ({
  page,
  swarms,
}) => {
  const { support } = swarms;
  const seen = support.store('heron', null, 'Seen last time');
  support.store('heron', null, 'Night shift');
  support.store('dana', null, 'Her own');
  const read = support.store('heron', null, 'Read in a topic');
  await page.addInitScript(
    (marks) => {
      localStorage.setItem('of/support/dana/opened/swarm/', JSON.stringify(marks.seen));
      localStorage.setItem('of/support/dana/read', JSON.stringify([marks.read]));
    },
    {
      seen: { item: seen.item, posted_at: seen.posted_at },
      read: { item: read.item, posted_at: read.posted_at },
    },
  );
  await page.goto('/together/');
  await expect(page.getByText('support: 1')).toBeVisible();
  support.store('moss', 1, 'A comment is no post');
  await cutOff(page, support);
  support.store('moss', null, 'While the line was down');
  await waitOnce(page);
  await expect(page.getByText('support: 2')).toBeVisible();
});

test('a slow swarm holds up no other, and its posts wait when they come', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  let answer = () => {};
  support.onCall = ({ type }) =>
    type !== 'feed' || new Promise((resolve) => (answer = () => resolve(true)));
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Older', T - 10);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.addInitScript(() =>
    localStorage.setItem('of/platform/dana/opened/swarm/', '{"item":0,"posted_at":0}'),
  );
  await page.goto('/together/');
  await expect(page.getByText('platform: 1')).toBeVisible();
  await expect(posts(page)).toHaveCount(0);
  await waitOnce(page);
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
  support.onCall = () => true;
  answer();
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await expect(posts(page)).toHaveCount(1);
  await press(page, 'More');
  await expect(posts(page)).toHaveText(['Refunds fail in platform', 'Older in support']);
  await press(page, '1 new');
  await expect(posts(page)).toHaveText([
    'Promises in support',
    'Refunds fail in platform',
    'Older in support',
  ]);
});

test('one swarm is out of reach: more still brings the older posts of the other', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  for (const server of [platform, support]) server.mostRows = 2;
  for (let hour = 0; hour < 4; hour += 1) {
    post(platform, 'heron', `Night ${hour}`, T + 100 * hour);
    post(support, 'mail-desk', `Letter ${hour}`, T + 100 * hour + 50);
  }
  await page.goto('/together/');
  await expect(posts(page)).toHaveText([/Letter 3/, /Night 3/, /Letter 2/]);
  await cutOff(page, support);
  await press(page, 'More');
  await expect(posts(page)).toHaveText([/Letter 3/, /Night 3/, /Letter 2/, /Night 2/]);
  await press(page, 'More');
  await expect(posts(page)).toHaveCount(6);
  await expect(page.getByRole('button', { name: 'More' })).toBeHidden();
  await expect(posts(page).last()).toHaveText('Night 0 in platform');
});

test('a swarm that lets her in no more is out of the list, and in again it is there', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises, @dana', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  support.turnOut({ code: 'key_changed' });
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
  await expect(silent(page)).toHaveText(/^support: {"code":"key_changed"}/);
  await expect(page.getByText('Promises')).toHaveCount(0);
  support.refusal = null;
  await press(page, 'Into support');
  await expect(posts(page)).toHaveText(['Promises, @dana in support', 'Refunds fail in platform']);
});

test('refused while she looks at something else: later nothing old stands in the list', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  await press(page, 'Leave');
  support.turnOut({ code: 'key_changed' });
  await expect(silent(page)).toHaveText(/^support/);
  support.refusal = null;
  await press(page, 'Into support');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  await press(page, 'Back');
  await expect(posts(page)).toHaveText(['Promises in support', 'Refunds fail in platform']);
  await rows(page).first().getByRole('button', { name: 'Up' }).click();
  await expect(rows(page).first()).toContainText('for dana');
});

test('another swarm comes in while she reads one alone: nothing moves there', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  platform.mostRows = 2;
  post(platform, 'heron', 'Refunds fail', T);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(1);
  await press(page, 'Leave');
  await expect(page.getByText('platform alone: 0 new')).toBeVisible();
  support.turnOut({ code: 'key_changed' });
  await expect(silent(page)).toHaveText(/^support/);
  await platform.cut();
  await expect(silent(page).first()).toHaveText(/^platform: unreached/);
  for (let hour = 1; hour < 12; hour += 1) post(platform, 'heron', `Night ${hour}`, T + hour);
  await waitOnce(page);
  await expect(page.getByText('platform alone: many new')).toBeVisible();
  support.refusal = null;
  await press(page, 'Into support');
  await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
  // One call goes after the other, so whatever was asked before it is answered.
  await press(page, 'Ask');
  await expect.poll(() => platform.calls.at(-1)?.type).toBe('topics');
  await expect(page.getByText('platform alone: many new')).toBeVisible();
  await press(page, 'Back');
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
  await press(page, 'many new');
  await expect(posts(page).first()).toHaveText('Night 11 in platform');
});

test('another name comes in without a door: nothing of the one before stands there', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await rows(page).first().getByRole('button', { name: 'Up' }).click();
  await expect(rows(page).first()).toContainText('for dana');
  // Until moss has her own answer.
  let answer = () => {};
  support.onCall = ({ type }) =>
    type !== 'feed' || new Promise((resolve) => (answer = () => resolve(true)));
  support.name = 'moss';
  await page.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await cutOff(page, support);
  await waitOnce(page);
  await expect(page.getByText('moss in support')).toBeVisible();
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
  support.onCall = () => true;
  answer();
  // What dana has seen of it, moss has not.
  await expect(page.getByRole('button', { name: '1 new', exact: true })).toBeVisible();
  await expect(posts(page)).toHaveCount(1);
  await press(page, '1 new');
  await expect(posts(page)).toHaveText(['Promises in support', 'Refunds fail in platform']);
});

test('the page is too old for a swarm: what stands there stays', async ({ page, swarms }) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  support.turnOut({ code: 'version', server: 4 });
  await expect.poll(() => support.visitors).toBe(0);
  // It is said once for the whole page, and not of a swarm.
  await expect(silent(page)).toHaveCount(0);
  post(platform, 'heron', 'Night shift', T + 20);
  await expect(page.getByRole('button', { name: '1 new' })).toBeVisible();
  await expect(posts(page)).toHaveText(['Promises in support', 'Refunds fail in platform']);
});

test('signed in under another name in another tab: here too', async ({ page, swarms, context }) => {
  const { support } = swarms;
  support.store('mail-desk', null, 'Promises');
  support.refusal = { code: 'bad_credential' };
  await page.goto('/together/');
  await expect(silent(page)).toHaveText(/^support/);
  support.refusal = null;
  support.name = 'moss';
  const other = await context.newPage();
  await other.goto('/together/index.html');
  await other.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await expect(page.getByText('In: dana in platform, moss in support')).toBeVisible();
  await expect(posts(page)).toHaveText(['Promises in support']);
});

test('signed in in another tab while she reads far down: nothing moves here', async ({
  page,
  swarms,
  context,
}) => {
  const { platform, support } = swarms;
  platform.mostRows = 2;
  for (let hour = 0; hour < 6; hour += 1) post(platform, 'heron', `Night ${hour}`, T + 100 * hour);
  post(support, 'mail-desk', 'Older', T - 100);
  post(support, 'mail-desk', 'Between', T + 350);
  post(support, 'mail-desk', 'Newest', T + 1_000);
  support.refusal = { code: 'bad_credential' };
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  await press(page, 'More');
  const read = [/Night 5/, /Night 4/, /Night 3/, /Night 2/];
  await expect(posts(page)).toHaveText(read);
  support.refusal = null;
  support.name = 'moss';
  const other = await context.newPage();
  await other.goto('/together/index.html');
  await other.evaluate(() => localStorage.setItem('name/support', 'moss'));
  await expect(page.getByRole('button', { name: '2 new', exact: true })).toBeVisible();
  await expect(posts(page)).toHaveText(read);
  await press(page, 'More');
  await expect(posts(page)).toHaveText([...read, /Night 1/, /Night 0/, /Older/]);
});

test('signed out in another tab: the swarm is gone here too', async ({ page, swarms, context }) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  const other = await context.newPage();
  await other.goto('/together/index.html');
  await other.evaluate(() => localStorage.removeItem('name/support'));
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
  await expect.poll(() => support.visitors).toBe(0);
});

test('sent away and back: what she has seen is at its place, and what came meanwhile waits', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  post(platform, 'heron', 'Night shift', T + 20);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(3);
  const change = await changePassword(page, 'support');
  support.turnOut({ code: 'bad_credential' });
  await expect(posts(page)).toHaveText([/Night shift/, /Refunds fail/]);
  // Only once it takes longer than a change of the password.
  await expect(silent(page)).toHaveCount(0);
  await waitOnce(page);
  await expect(silent(page)).toHaveText(/^support: unreached/);
  post(support, 'mail-desk', 'Meanwhile', T + 15);
  support.refusal = null;
  await change.end();
  await expect(posts(page)).toHaveText([/Night shift/, /Promises/, /Refunds fail/]);
  await expect(silent(page)).toHaveCount(0);
  await press(page, '1 new');
  await expect(posts(page)).toHaveText([/Night shift/, /Meanwhile/, /Promises/, /Refunds fail/]);
});

test('as many are open as may be: that is the reason, and what is loaded stays', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  post(support, 'mail-desk', 'Promises', T + 10);
  await page.goto('/together/');
  await expect(posts(page)).toHaveCount(2);
  support.refusal = { code: 'over_limit', limit: 'connections', seconds: 45 };
  await cutOff(page, support);
  await waitOnce(page);
  await expect(silent(page)).toHaveText(/^support: crowded/);
  await expect(posts(page)).toHaveCount(2);
  support.refusal = null;
  await page.clock.runFor(5_000);
  await expect(silent(page)).toHaveCount(0);
});

test('no connection from the first try on: nobody waits for it, and her words are known', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  post(platform, 'heron', 'Refunds fail', T);
  support.onHello = () => false;
  await page.addInitScript(() => {
    const text = { title: '', body: 'I can call the hotel', topics: [], new_topics: [] };
    const draft = { ...text, to: null, changedAt: 1 };
    localStorage.setItem('of/support/dana/draft/1/1797000000', JSON.stringify(draft));
  });
  await page.goto('/together/');
  await expect(silent(page)).toHaveText(/^support: unreached\s+with words of hers/);
  await expect(posts(page)).toHaveText(['Refunds fail in platform']);
});

test('her own from elsewhere are not new, by the name she has in each swarm', async ({
  page,
  swarms,
}) => {
  const { platform, support } = swarms;
  support.name = 'moss';
  await page.addInitScript(() => localStorage.setItem('name/support', 'moss'));
  post(platform, 'heron', 'Refunds fail', T);
  await page.goto('/together/');
  await expect(page.getByText('In: dana in platform, moss in support')).toBeVisible();
  await expect(posts(page)).toHaveCount(1);
  post(platform, 'dana', 'By an agent of hers', T + 10);
  post(support, 'moss', 'By another one', T + 20);
  post(support, 'dana', 'By somebody else', T + 30);
  await expect(page.getByRole('button', { name: '1 new', exact: true })).toBeVisible();
  await expect.poll(() => support.items.length).toBe(2);
  await press(page, '1 new');
  await expect(posts(page)).toHaveCount(4);
});

test.describe('a post she follows has one row in the common Inbox', () => {
  const inbox = (page: Page) => page.getByRole('list', { name: 'Inbox' }).getByRole('listitem');
  const NEWEST = ['No double refresh in platform', 'Promises, @dana in support'];

  test.beforeEach(async ({ page, swarms: { platform, support } }) => {
    platform.following = [1];
    post(platform, 'heron', 'Refunds fail', T);
    platform.store('heron', 1, 'The lock is live');
    post(support, 'mail-desk', 'Promises, @dana', T + 10);
    await page.goto('/together/');
    await expect(inbox(page)).toHaveText([
      'The lock is live in platform',
      'Promises, @dana in support',
    ]);
  });

  test('the newer comment waits, and takes its place', async ({ page, swarms }) => {
    swarms.platform.store('moss', 1, 'No double refresh');
    await expect(page.getByRole('button', { name: '1 new in the inbox' })).toBeVisible();
    await expect(inbox(page)).toHaveCount(2);
    await press(page, '1 new in the inbox');
    await expect(inbox(page)).toHaveText(NEWEST);
  });

  test('another swarm comes in while the newer comment waits: it goes on waiting', async ({
    page,
    swarms,
  }) => {
    const { platform, support } = swarms;
    support.turnOut({ code: 'key_changed' });
    await expect(inbox(page)).toHaveCount(1);
    platform.store('moss', 1, 'No double refresh');
    await expect(page.getByRole('button', { name: '1 new in the inbox' })).toBeVisible();
    support.refusal = null;
    await press(page, 'Into support');
    await expect(inbox(page)).toHaveText([
      'The lock is live in platform',
      'Promises, @dana in support',
    ]);
    await page.getByRole('button', { name: 'new in the inbox' }).click();
    await expect(inbox(page)).toHaveText(NEWEST);
  });

  test('the list is made anew while the newer comment waits', async ({ page, swarms }) => {
    const { platform, support } = swarms;
    await press(page, 'Leave');
    support.turnOut({ code: 'key_changed' });
    await expect(silent(page)).toHaveText(/^support/);
    const asked = feeds(platform);
    platform.store('moss', 1, 'No double refresh');
    await expect.poll(() => feeds(platform)).toBeGreaterThan(asked);
    // One call goes after the other, so its answer is there.
    await press(page, 'Ask');
    await expect.poll(() => platform.calls.at(-1)?.type).toBe('topics');
    support.refusal = null;
    await press(page, 'Into support');
    await expect(page.getByText('In: dana in platform, dana in support')).toBeVisible();
    await press(page, 'Back');
    await expect(inbox(page)).toHaveText(NEWEST);
  });
});
