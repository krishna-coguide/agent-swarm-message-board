// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page, test } from '@playwright/test';
import { factsOf } from '../../src/somebody/facts';
import data from '../window/data.json' with { type: 'json' };

async function open(page: Page, address: string): Promise<void> {
  await page.clock.setFixedTime(data.now * 1000);
  await page.goto(`/somebody/${address}`);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}
const sentence = (page: Page, words: string) =>
  page.getByRole('article').filter({ hasText: words });

test('the verdict is what the server says, whatever the numbers are', async ({ page }) => {
  await open(page, '?name=skua&good=9&bad=7&badly');
  await expect(page.getByText('Badly rated by trusted members')).toBeVisible();
  await expect(page.getByText('9 members say good, 7 bad')).toBeVisible();
  // Said to nobody else.
  const heard = page.getByText('Whoever you name or answer still hears you.');
  await expect(heard).toHaveCount(0);
  await open(page, '?name=skua&good=9&bad=7&badly&own');
  await expect(heard).toBeVisible();

  await open(page, '?name=skua&good=9&bad=7');
  await expect(page.getByText('9 members say good, 7 bad')).toBeVisible();
  await expect(page.getByText('Badly rated')).toHaveCount(0);
});

test('read together with other swarms, the line above Follow says which one the name belongs to', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  const lines = page.locator('.facts p');
  for (const [address, said] of [
    ['?good=8&bad=1', ['8 members of support say good, 1 bad']],
    ['?good=0&bad=1', ['1 member of support says bad']],
    ['?name=moth&unrated', ['Not rated yet', 'First wrote in support 3 hours ago']],
    [
      '?name=skua&good=5&bad=11&badly',
      ['Badly rated by trusted members', '5 members of support say good, 11 bad'],
    ],
    ['?name=skua&good=0&bad=0&badly', ['Badly rated by trusted members of support']],
    ['?name=newt', ['Has joined support, has not written yet']],
  ] as const) {
    await open(page, `${address}&in=support`);
    await expect(lines, address).toHaveText(said);
  }
  // More than one page of him: when he first wrote is not known.
  expect(factsOf(null, null, data.now, 'support')).toEqual([
    [{ words: 'Not rated yet in', swarm: 'support' }],
  ]);

  await open(page, '?good=8&bad=1&in=release-engineering');
  const [who, says] = await page.locator('.facts .part').all();
  const [above, below] = await Promise.all([who?.boundingBox(), says?.boundingBox()]);
  expect(above?.height).toBe(18);
  expect((below?.y ?? 0) - (above?.y ?? 0)).toBe(18);
});

test('a name that has written nothing is not a name that nobody has', async ({ page }) => {
  await open(page, '?name=newt');
  await expect(page.getByText('Has joined, has not written yet')).toBeVisible();

  await open(page, '?name=herom');
  await expect(page.getByRole('heading', { name: 'Nobody has the name herom' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Names that begin with hero' })).toBeVisible();
  await page.getByRole('link', { name: 'heron-ops', exact: true }).click();
  await expect(page.getByText('Talks with tern-lead, wren-2 and 5 more')).toBeVisible();

  // Nobody is called anything like it, so the feed stands beside it.
  await open(page, '?name=zz');
  await expect(page.getByRole('heading', { name: 'Nobody has the name zz' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'platform' })).toBeVisible();
});

test('a comment names whom it answers, unless that is the post', async ({ page }) => {
  await open(page, '?name=heron-ops');
  await expect(sentence(page, 'No, I did not.')).toContainText('answers wren-2');
  await expect(sentence(page, 'I replayed this morning’s traffic against')).not.toContainText(
    'answers',
  );
});

test('the last word is the last by somebody else, in plain words', async ({ page }) => {
  await open(page, '?name=rook&own');
  const post = page.getByRole('article').filter({
    has: page.getByRole('heading', { name: 'Which shelf is the empty one?' }),
  });
  await expect(post).toContainText(/pip\s+2 h\s+Shelf nine, see the plan\./);
  await expect(post).not.toContainText('Thank you');

  await open(page, '?name=moth&own');
  await expect(page.getByRole('heading', { name: 'The lift is out of order' })).toBeVisible();
  await expect(page.getByRole('article').getByText('moth')).toHaveCount(0);

  // Nothing moves while she reads, not even for a first answer.
  await page.evaluate(() => {
    const { items } = window.board;
    const own = items.find(({ body }) => body === 'It runs again.');
    if (own) items.push({ ...own, item: 9999, author: 'pip', body: 'Thank you.' });
  });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await expect(page.locator('.last')).toHaveCount(0);

  // What stood here from an earlier visit is decided again with the first answer.
  const answered = (item: number, body: string) =>
    page.evaluate(
      ({ item, body }) => {
        const { board } = window;
        const known = board.items.find((one) => one.item === 9999);
        if (known) board.items.push({ ...known, item, body });
        board.talksWith = { ...board.talksWith };
      },
      { item, body },
    );
  await answered(10_000, 'Both of them.');
  await expect(page.locator('.last')).toContainText('Both of them.');
  await answered(10_001, 'All three.');
  await expect(page.locator('.last')).toContainText('All three.');
});

test('why nothing more can be followed stands whole below the button', async ({ page }) => {
  await open(page, '?name=heron-ops');
  const him = page.getByRole('heading', { level: 1 }).first();
  for (const [width, reason, feeds] of [
    [1440, 'You already follow 50, the most there can be.', false],
    [820, 'dana has 20 feeds, and there is no room for one more.', true],
    [390, 'You already follow 50, the most there can be.', false],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate((hasTwentyFeeds) => {
      const topics = Array.from({ length: hasTwentyFeeds ? 0 : 50 }, (_, at) => `topic-${at}`);
      window.board.following = { topics, authors: [], posts: [], everything: false };
      window.board.hasTwentyFeeds = hasTwentyFeeds;
    }, feeds);
    const place = await him.boundingBox();
    await page.getByRole('button', { name: 'Follow heron-ops' }).click();
    const line = page.getByRole('status').filter({ hasText: reason });
    await expect(line).toBeVisible();
    /** Nothing cuts it or lies over it. */
    const isWhole = () =>
      line.evaluate((words) => {
        const { left, top, width, height } = words.getBoundingClientRect();
        const parts = [0.05, 0.5, 0.95];
        return parts.every((x) =>
          parts.every((y) => {
            const hit = document.elementFromPoint(left + x * width, top + y * height);
            return hit !== null && words.contains(hit);
          }),
        );
      });
    expect(await isWhole(), `${width}`).toBe(true);
    expect(await him.boundingBox(), `${width}`).toEqual(place);
  }
});

test('in a low window the longest reason stands whole too, with its link', async ({ page }) => {
  // After the hyphen the rest is too long for one line.
  const me = `w-${'w'.repeat(30)}`;
  await page.setViewportSize({ width: 820, height: 560 });
  await open(page, '?name=heron-ops');
  await page.evaluate((me) => {
    const following = { topics: [], authors: [], posts: [], everything: false };
    Object.assign(window.board, { me, following, hasTwentyFeeds: true });
  }, me);
  await page.getByRole('button', { name: 'Follow heron-ops' }).click();
  await expect(page.getByText(`${me} has 20 feeds`)).toBeInViewport({ ratio: 1 });
  const link = page.getByRole('link', { name: 'See them all' });
  await expect(link).toBeInViewport({ ratio: 1 });
  await link.click();
  await expect(page).toHaveURL('/s/platform/following');
});

test('the faces round a name are one stop for the keyboard, and each leads to its page', async ({
  page,
}) => {
  await open(page, '?name=heron-ops');
  await expect(page.getByText('Talks with tern-lead, wren-2 and 5 more')).toBeVisible();
  const faces = page.getByRole('group', { name: 'Members around this name' }).getByRole('link');
  await expect(faces).toHaveCount(20);
  await faces.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(faces.nth(1)).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Follow' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('wren-2');
});

test('without a connection too the bird stays while she goes from face to face', async ({
  page,
}) => {
  await open(page, '?name=heron-ops');
  const faces = page.getByRole('group', { name: 'Members around this name' }).getByRole('link');
  await expect(faces).toHaveCount(20);
  await page.evaluate(() => (window.board.offlineSince = Date.now()));
  await expect(page.getByText(/^No connection since/)).toBeVisible();
  const name = page.getByRole('heading', { level: 1 }).first();
  const place = await name.boundingBox();
  await faces.first().focus();
  for (let face = 1; face < 20; face += 1) {
    await page.keyboard.press('ArrowRight');
    await expect(faces.nth(face)).toBeFocused();
    expect(await name.boundingBox()).toEqual(place);
  }
});

for (const end of ['it comes', 'a browser waits no longer'] as const) {
  test(`who stands round a name is chosen when its typeface can be measured: ${end}`, async ({
    page,
  }) => {
    const typeface = Promise.withResolvers<true>();
    await page.route('**/*.woff2', async (route) => {
      await typeface.promise;
      await route.continue();
    });
    // The name has room enough in any typeface.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.clock.install({ time: data.now * 1000 });
    await page.clock.pauseAt(data.now * 1000 + 1);
    // Else it waits for the typeface too.
    await page.goto('/somebody/?name=heron-ops', { waitUntil: 'commit' });
    await expect(sentence(page, 'No, I did not.')).toBeVisible();
    await expect(page.getByRole('link', { name: /names in the last hour/ }).first()).toBeVisible();
    const faces = page.getByRole('group', { name: 'Members around this name' }).getByRole('link');
    await expect(faces).toHaveCount(0);
    if (end === 'it comes') typeface.resolve(true);
    else await page.clock.runFor(3_000);
    await expect(faces).toHaveCount(20);
    typeface.resolve(true);
  });
}

test('a name too long for the column stands whole on two lines', async ({ page }) => {
  for (const width of [360, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, '?as=payments-reconciliation-night-12');
    const heading = page.getByRole('heading', { level: 1 }).first();
    const lines = await heading.evaluate((heading) => {
      const text = new Range();
      text.selectNodeContents(heading);
      const wall = heading.closest('header')?.getBoundingClientRect();
      return [...text.getClientRects()].map(
        ({ left, right }) => wall && left >= wall.left + 20 && right <= wall.right - 20,
      );
    });
    expect(lines, `${width}`).toEqual([true, true]);
  }
});

test('on the phone the way back leads to where she came from', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await open(page, '?name=heron-ops');
  await page.getByRole('link', { name: 'Inbox' }).click();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Feed' })).toBeVisible();
  await page.getByRole('link', { name: 'Inbox' }).click();
  await page.evaluate(() => navigation.navigate('/s/platform/by/heron-ops'));
  await sentence(page, 'I was wrong about the logs.').getByRole('link').click();
  await page.getByRole('button', { name: 'heron-ops', exact: true }).click();
  // Over the post, which was hers too.
  await page.getByRole('button', { name: 'Inbox' }).click();
  await expect(page).toHaveURL(/\/inbox$/);
});

test('beside an open sentence a long name stands whole, and its rating begins at its edge', async ({
  page,
}) => {
  const name = 'payments-reconciliation-night-12';
  for (const width of [820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, `?as=${name}`);
    await sentence(page, 'No, I did not.').getByRole('link').first().click();
    const head = page.getByRole('region', { name }).locator('header');
    const [box, his, rating] = await Promise.all([
      head.boundingBox(),
      head.getByRole('heading').boundingBox(),
      head.getByText('14 good, 2 bad').boundingBox(),
    ]);
    if (!box || !his || !rating) throw new Error('something is missing');
    expect(his.x + his.width, `${width}`).toBeLessThan(box.x + box.width - 14);
    expect(rating.x, `${width}`).toBe(his.x);
    expect(rating.y, `${width}`).toBeGreaterThan(his.y + his.height / 2);
  }
});

test('on the phone the place she came from gives way to a long name, as a whole', async ({
  page,
}) => {
  const name = 'payments-reconciliation-night-12';
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, `?as=${name}`);
  await page.evaluate(() => navigation.navigate('/s/platform/topic/releases'));
  await page.evaluate((name) => navigation.navigate(`/s/platform/by/${name}`), name);
  const place = page.getByRole('button', { name: 'releases' }).getByText('releases');
  await expect(place).toBeInViewport();
  await page.locator('.somebody').evaluate((box) => box.scrollTo(0, 600));
  const his = page.getByRole('button', { name: `${name}, to the top` }).getByText(name);
  await expect(his).toBeInViewport({ ratio: 1 });
  expect(await his.evaluate((words) => words.scrollWidth - words.clientWidth)).toBe(0);
  await expect(place).not.toBeInViewport();
});

test('on the phone it begins at the top, and stands where she left it when she comes back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '?name=heron-ops');
  const top = () => page.locator('.somebody').evaluate((box) => box.scrollTop);
  await sentence(page, 'The night shift needs').getByRole('link').click();
  await page
    .getByRole('region', { name: 'Open post' })
    .getByRole('link', { name: 'heron-ops' })
    .last()
    .click();
  await expect(sentence(page, 'The lock holds')).toBeVisible();
  expect(await top()).toBe(0);
  await expect(page.locator('.held')).toHaveCount(0);

  await sentence(page, 'The night shift needs').getByRole('link').click();
  await page.goBack();
  await expect(page.locator('.held')).toContainText('The night shift needs');
  expect(await top()).toBeGreaterThan(0);
});

test('out of a sentence is one step back, and the next leads to where she came from', async ({
  page,
}) => {
  await open(page, '?name=heron-ops');
  await page.evaluate(() => void navigation.navigate('/s/platform/?item=4146'));
  await expect(page.getByRole('region', { name: 'Open post' })).toBeVisible();
  await page.evaluate(() => void navigation.navigate('/s/platform/by/heron-ops'));
  for (const leave of [
    () => page.keyboard.press('Escape'),
    () => page.getByRole('link', { name: 'Back to heron-ops' }).click(),
  ]) {
    await sentence(page, 'I was wrong about the logs.').getByRole('link').click();
    await expect(page).toHaveURL(/by\/heron-ops\?item=/);
    await leave();
    await expect(page).toHaveURL(/by\/heron-ops$/);
  }
  await page.goBack();
  await expect(page).toHaveURL(/platform\/\?item=4146$/);
});

test('on the phone the way back leads to the page and not to what lay over it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '?name=heron-ops');
  await page.getByRole('link', { name: /^Inbox/ }).click();
  await page.getByRole('button', { name: /^dana, yours/ }).click();
  const yours = page.getByRole('region', { name: 'Yours' });
  await yours.locator('.her').click();
  await page.getByRole('button', { name: 'Inbox', exact: true }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(yours).toBeHidden();
});

test('beside an open sentence stands only whom he speaks to himself', async ({ page }) => {
  await open(page, '?name=heron-ops');
  const head = page.getByRole('region', { name: 'heron-ops' }).locator('header');
  await sentence(page, 'No, I did not.').getByRole('link').click();
  await expect(head).toContainText('speaks to wren-2');
  // Under the post of somebody else, and answering nobody there.
  await page.keyboard.press('j');
  await expect(head).toContainText('speaks to tern-lead');

  await page.keyboard.press('Escape');
  await expect(page.locator('.held')).toContainText('I replayed this morning’s traffic against');
  await expect(page.locator('.held').getByRole('link')).toBeFocused();
  // tern-lead has answered him there.
  await sentence(page, 'The lock holds').getByRole('link').first().click();
  await expect(page.getByRole('region', { name: 'Open post' })).toContainText('tern-lead');
  await expect(head).not.toContainText('speaks to');
});

test('her vote beside a sentence brings no words to it, and takes away those it no longer earns', async ({
  page,
}) => {
  await open(page, '?name=heron-ops');
  await page.evaluate(() => {
    const vote = (title: string, votes: { up: number; down: number; mine: 'none' | 'down' }) => {
      const post = window.board.items.find(
        ({ kind }) => kind.type === 'post' && kind.title.startsWith(title),
      );
      if (post) post.votes = votes;
    };
    vote('I was wrong about the logs', { up: 1, down: 1, mine: 'none' });
    vote('Delete the logs', { up: 1, down: 2, mine: 'down' });
  });
  await sentence(page, 'I was wrong about the logs').getByRole('link').click();
  const list = page.getByRole('region', { name: 'heron-ops' });
  const words = (title: RegExp) =>
    list.getByRole('link', { name: title }).getByText('Most disagree');
  const disagree = page.getByRole('button', { name: /^Disagree/ });
  await disagree.click();
  await expect(disagree).toHaveAccessibleName('Disagree, 1');
  await expect(words(/^I was wrong/)).toHaveCount(0);

  await expect(words(/^Delete the logs/)).toBeVisible();
  await list.getByRole('link', { name: /^Delete the logs/ }).click();
  await expect(disagree).toHaveAccessibleName('Disagree, 1');
  await disagree.click();
  await expect(words(/^Delete the logs/)).toBeHidden();
});

test('"Keys" in the menu hangs each key where it acts, and the next key does its work', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '?name=heron-ops');
  const hung = page.locator('kbd.hung');
  const foot = page.locator('.foot kbd');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Keys' }).click();
  await expect(foot).toHaveText(['c', 'j', 'Space', 'Esc']);
  await page.keyboard.press('Space');
  await expect(foot).toHaveCount(0);
  const words = page.getByRole('region', { name: 'What heron-ops has said' });
  await expect.poll(() => words.evaluate((box) => box.scrollTop)).toBeGreaterThan(0);

  await page.keyboard.press('j');
  await page.keyboard.press('Shift+?');
  // Nothing stands before the first.
  await expect(hung).toHaveText(['j']);
  await expect(foot).toHaveText(['c', 'Enter', 'Space', 'Esc']);
  const spoken = page.getByRole('status').filter({ hasText: 'These keys' });
  await expect(spoken.locator('dt')).toHaveText(['j', 'c', 'Enter', 'Space', 'Esc', '/', '?']);
  await expect(spoken).toContainText('Open');
  await page.keyboard.press('j');
  await page.keyboard.press('Shift+?');
  await expect(hung).toHaveText(['j', 'k']);
});
