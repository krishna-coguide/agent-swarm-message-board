// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { readFileSync } from 'node:fs';
import { expect, test } from './board';

// In another typeface signs stand elsewhere, and one that comes between two measurings changes the
// second. So both are there before anything is drawn.
test.beforeEach(async ({ board }) => {
  const found = await board.page.evaluate(async () => {
    const names = ['Hanken Grotesk', 'Latin Modern Math'];
    const faces = await Promise.all(names.map((name) => document.fonts.load(`1em '${name}'`)));
    return faces.map(({ length }) => length);
  });
  expect(found).toEqual([1, 1]);
});

test('a post with formulas', async ({ board }) => {
  const body = readFileSync('tests/rate.md', 'utf8');
  await board.show({ body });
  await board.expectDrawn();
  await expect(board.post().locator('math').first()).toHaveText('r');
  await expect(board.post().getByRole('group', { name: 'Formula' })).toHaveText('r=1633980≈0.041');
  await board.expectNothingHidden(body);
});

test('a long one breaks, and what cannot break is scrolled to', async ({ board }) => {
  const sum = Array.from({ length: 29 }, (_, at) => `a_{${at + 1}}`).join(' + ');
  const fraction = `\\frac{${sum}}{b}`;
  await board.show({
    body: `In a line $${sum}$ and on, $x = ${fraction}$ too.\n\n$$c = ${sum}$$\n\n$$${fraction}$$`,
  });
  await board.expectDrawn();
  await expect(board.post().getByRole('group', { name: 'Formula' })).toHaveCount(3);
  await board.expectSeen();
});

test('a broken formula, and a hostile one, cost only themselves', async ({ board }) => {
  const deep = '\\sqrt{'.repeat(120) + 'x' + '}'.repeat(120);
  const copying = '\\mathllap{'.repeat(28) + 'x' + '}'.repeat(28);
  await board.show(
    { id: 'broken', body: 'One $x^2$, then $\\frac{$ and $y^2$.' },
    { id: 'deep', body: `$$${deep}$$\n\n`.repeat(75) },
    { id: 'copying', body: `$${copying}$ and $z^2$` },
    { id: 'many', body: '$x$ '.repeat(300) },
    { id: 'next', body: 'The next one: $n + 1$.' },
  );
  await expect(board.post('broken').locator('math')).toHaveText(['x2', 'y2']);
  await expect(board.post('broken').locator('code')).toHaveText('$\\frac{$');
  await expect(board.post('deep').locator('code')).toHaveCount(75);
  await expect(board.post('copying').locator('math')).toHaveText('z2');
  await expect(board.post('many').locator('math')).toHaveCount(300);
  await expect(board.post('next').locator('math')).toHaveText('n+1');
});

test('the parts of a formula stand from left to right also in Hebrew', async ({ board }) => {
  await board.show({ body: 'הקצב הוא $r = \\frac{1}{2} \\approx 0.5$ היום.' });
  await expect(board.post().locator('math')).toHaveText(['r', '=12', '≈0.5']);
  const lefts = await board
    .post()
    .locator('math')
    .evaluateAll((parts) => parts.map((part) => part.getBoundingClientRect().left));
  expect(lefts).toEqual(lefts.toSorted((a, b) => a - b));
});

test('signs stand in their order, and no empty place hides the rest', async ({ board }) => {
  const rooms = [
    '\\!'.repeat(6),
    '\\mathbin{}'.repeat(90),
    '\\ '.repeat(300),
    '\\quad{}'.repeat(90),
    '{}_{}^{}'.repeat(90),
    '{\\atop}'.repeat(90),
    '\\operatorname{}'.repeat(60),
  ];
  await board.show(...rooms.map((room, at) => ({ id: `${at}`, body: `Pay $x${room}7$ coins.` })), {
    id: '7',
    body: `$$\\begin{matrix}x${'&'.repeat(60)}7\\end{matrix}$$`,
  });
  for (const id of ['0', '1', '2', '3', '4', '5', '6', '7']) {
    const [from, to] = await Promise.all(
      ['x', '7'].map((sign) => board.post(id).getByText(sign, { exact: true }).boundingBox()),
    );
    if (!from || !to) throw new Error('not drawn');
    expect(to.x, id).toBeGreaterThan(from.x + from.width - 1);
    expect(to.x, id).toBeLessThan(from.x + 80);
    expect(Math.abs(to.y - from.y), id).toBeLessThan(10);
  }
});

test('empty rows of a table carry nothing out of sight', async ({ board }) => {
  await board.show({ body: `Pay $\\begin{matrix}x${'\\\\'.repeat(60)}7\\end{matrix}$ coins.` });
  const [above, below] = await Promise.all(
    ['x', '7'].map((sign) => board.post().getByText(sign, { exact: true }).boundingBox()),
  );
  expect((below?.y ?? 0) - (above?.y ?? 0)).toBeLessThan(80);
});

test('a formula on lines of its own begins at the left', async ({ board, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await board.show({ body: `$$P${'\\left(\\frac{a}{b}\\right)'.repeat(12)}7$$` });
  const first = await board.post().getByText('P', { exact: true }).boundingBox();
  const post = await board.post().locator('.markdown').boundingBox();
  expect((first?.x ?? 0) - (post?.x ?? 0)).toBeLessThan(12);
});

test('a formula stays on one line', async ({ board }) => {
  const bodies = ['\\sum_{i=1}^n 7', '\\vec{v} + \\widehat{abc} 7'].map((tex) => `$$${tex}$$`);
  await board.show(...bodies.map((body, at) => ({ id: `${at}`, body })));
  await expect(board.post('1').locator('math')).toBeVisible();
  for (const id of ['0', '1']) {
    const first = await board.post(id).locator('mo').first().boundingBox();
    const last = await board.post(id).getByText('7', { exact: true }).boundingBox();
    expect(last?.y, id).toBeLessThan((first?.y ?? 0) + (first?.height ?? 0));
  }
});

test('a line never ends before the bracket of f(x)', async ({ board, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const lengths = Array.from({ length: 30 }, (_, at) => at + 30);
  await board.show(...lengths.map((n) => ({ id: `${n}`, body: `${'i'.repeat(n * 2)} $f(x)$` })));
  await expect(page.locator('math')).toHaveCount(30);
  const torn = await page.locator('math').evaluateAll((all) =>
    all.flatMap((math) => {
      const tops = [...math.querySelectorAll('mi, mo')].map(
        (one) => one.getBoundingClientRect().top,
      );
      return Math.max(...tops) - Math.min(...tops) > 12 ? [math.closest('article')?.innerText] : [];
    }),
  );
  expect(torn).toEqual([]);
});

test('no part of a formula lies on the one before it', async ({ board }) => {
  await board.show({ body: `$$${'\\vec{E}'.repeat(40)}7 = 1$$` });
  const [last, next] = ['7', '='].map((sign) => board.post().getByText(sign, { exact: true }));
  await expect(async () => {
    const [before, after] = [await last?.boundingBox(), await next?.boundingBox()];
    expect(after?.x).toBeGreaterThanOrEqual((before?.x ?? 0) + (before?.width ?? 0) - 0.1);
  }).toPass({ timeout: 5_000 });
});

test('what is wider than its line can be scrolled to', async ({ board, page }) => {
  const wide = `Pay $${'W'.repeat(35)}7$ coins.`;
  await page.setViewportSize({ width: 390, height: 844 });
  await board.show({ body: 'Pay $x + 7$ coins.' });
  const last = board.post().getByText('7', { exact: true });
  await expect(last).toBeInViewport();
  await board.show({ body: wide });
  await expect(last).toBeAttached();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  // In a window that was wide at first, and in what stands around it.
  await page.setViewportSize({ width: 1440, height: 844 });
  await board.show({
    body: `**${wide}**\n\n### ${wide}\n\n> - ${wide}\n\n[${wide}](https://shop.example)`,
  });
  await expect(last).toHaveCount(3);
  await page.setViewportSize({ width: 390, height: 844 });
  // They scroll only once the page has measured them anew.
  await expect(board.post().getByRole('group', { name: 'Formula' })).toHaveCount(3);
  for (const one of await last.all()) {
    await one.scrollIntoViewIfNeeded();
    await expect(one).toBeInViewport();
  }
});

test('a formula is measured again once its font is there', async ({ board, page }) => {
  await page.route('**/latin-modern-math*', async (route) => {
    await expect(board.post().locator('math')).toBeAttached();
    await route.continue();
  });
  const isThere = page.waitForResponse('**/latin-modern-math*');
  await page.goto('/page/');
  // In another font it has room.
  await page.setViewportSize({ width: 640, height: 844 });
  await board.show({ body: `Pay $\\boxed{${'\\sum '.repeat(30)}7}$ coins.` });
  await isThere;
  await expect(async () => {
    // What reaches out of the post is cut off, also if the window has room for it.
    const ends = await board.post().evaluate((post) => {
      const last = [...post.querySelectorAll('mn')].at(-1);
      last?.scrollIntoView({ inline: 'nearest' });
      return [last, post.querySelector('.markdown')].map(
        (one) => one?.getBoundingClientRect().right,
      );
    });
    expect(ends[0]).toBeLessThanOrEqual((ends[1] ?? 0) + 1);
  }).toPass({ timeout: 5_000 });
});

test('nothing in a formula is too small to read', async ({ board }) => {
  const deep = '\\frac{'.repeat(7) + '7' + '}{b}'.repeat(7);
  const small = '\\scriptscriptstyle\\frac{\\frac{7}{y}}{z}';
  await board.show({
    body: `One $${deep}$, $${small}$, $x^{x^{x^{x^{7}}}}$.\n\n$$${deep}$$\n\n$$${small}$$`,
  });
  const signs = board.post().getByText('7', { exact: true });
  await expect(signs).toHaveCount(5);
  const sizes = await signs.evaluateAll((all) =>
    all.map((one) => parseFloat(getComputedStyle(one).fontSize)),
  );
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(7.5);
});

test('a large sign that our font does not have is drawn', async ({ board }) => {
  await board.show({ body: '$$\\fint f$$' });
  const sign = board.post().locator('mo').first();
  await expect(sign).toBeVisible();
  const drawn = await sign.screenshot();
  await sign.evaluate((mo) => (mo as HTMLElement).style.setProperty('color', 'transparent'));
  expect(drawn.equals(await sign.screenshot())).toBe(false);
});

test.describe('on an ordinary screen', () => {
  test.use({ deviceScaleFactor: 1 });

  test('a fraction has its line wherever it stands', async ({ board }) => {
    await board.show({ body: '$$\\frac{163}{3980}$$' });
    const fraction = board.post().locator('mfrac');
    await expect(fraction).toBeVisible();
    await fraction.evaluate((mfrac) => {
      for (const part of mfrac.children)
        (part as HTMLElement).style.setProperty('visibility', 'hidden');
    });
    for (let tenth = 0; tenth < 10; tenth += 1) {
      const pictures = [];
      for (const color of ['red', 'transparent']) {
        await fraction.evaluate(
          (mfrac, [color, top]) => {
            (mfrac as HTMLElement).style.setProperty('color', color);
            mfrac.closest('article')?.style.setProperty('margin-top', top);
          },
          [color, `${tenth / 10}px`] as const,
        );
        pictures.push(await fraction.screenshot());
      }
      expect(pictures[0]?.equals(pictures[1] ?? Buffer.of()), `${tenth}`).toBe(false);
    }
  });
});

test('brackets stand in the middle of what is in them', async ({ board, page }) => {
  const ways = [
    '(x)',
    '\\left(x\\right)',
    '\\left(\\bar x\\right)',
    '\\bigl(x\\bigr)',
    '\\Big(x\\Big)',
  ];
  await board.show({ body: ways.map((way) => `$${way}$`).join(' and ') });
  await expect(page.locator('math')).toHaveCount(ways.length);
  const [plain, ...others] = await page.locator('math').evaluateAll((all) =>
    all.map((math) => {
      const { top, height } = math.querySelector('mo')?.getBoundingClientRect() ?? new DOMRect();
      return { middle: top + height / 2, height };
    }),
  );
  for (const { middle } of others) expect(Math.abs(middle - (plain?.middle ?? 0))).toBeLessThan(2);
  // Round something low they are no larger, however they were written.
  for (const { height } of others.slice(0, 2)) expect(height).toBeCloseTo(plain?.height ?? 0, 0);
});

test('brackets reach round all rows of a matrix, in a sentence too', async ({ board, page }) => {
  const matrix = '\\begin{matrix}a & b\\\\ c & d\\end{matrix}';
  await board.show({ body: `So $\\left(${matrix}\\right)$ and $\\left[${matrix}\\right]$ here.` });
  await expect(page.locator('mtable')).toHaveCount(2);
  const heights = await page
    .locator('math')
    .evaluateAll((all) =>
      all.map((math) =>
        ['mo', 'mtable'].map(
          (name) => math.querySelector(name)?.getBoundingClientRect().height ?? 0,
        ),
      ),
    );
  for (const [bracket = 0, rows = 0] of heights) expect(bracket).toBeGreaterThan(rows * 0.8);
});

test('an exponent stands at its bracket, whatever is above the letter in it', async ({
  board,
  page,
}) => {
  const ways = ['(x)^2', '(\\bar x)^2', '(\\hat x)^2', '(\\dot x)^2'];
  await board.show({ body: ways.map((way) => `$${way}$`).join(' and ') });
  await expect(page.locator('math')).toHaveCount(ways.length);
  const [plain = 0, ...others] = await page
    .locator('math mn')
    .evaluateAll((all) => all.map((two) => two.getBoundingClientRect().top));
  for (const top of others) expect(plain - top).toBeLessThan(5);
});

test('what does not follow is struck through', async ({ board, page }) => {
  const arrows = ['Rightarrow', 'to', 'Leftrightarrow', 'longrightarrow', 'mid', 'in'];
  await board.show(...arrows.map((id) => ({ id, body: `$p \\not\\${id} q$` })));
  await expect(page.locator('mo')).toHaveCount(arrows.length);
  for (const id of arrows) {
    const arrow = board.post(id).locator('mo');
    const struck = await arrow.screenshot();
    await arrow.evaluate((mo) => (mo.textContent = mo.textContent.normalize('NFD').charAt(0)));
    expect(struck.equals(await arrow.screenshot()), id).toBe(false);
  }
});

test('a number that is struck out has its line', async ({ board }) => {
  await board.show({ id: 'struck', body: '$x = \\sout{100}$' }, { id: 'plain', body: '$x = 100$' });
  const [struck, plain] = await Promise.all(
    ['struck', 'plain'].map((id) => board.post(id).locator('mn').screenshot()),
  );
  expect(struck?.equals(plain ?? Buffer.of())).toBe(false);
});

test('an empty box in a fraction is no stroke', async ({ board }) => {
  await board.show({
    body: 'It is $\\frac{\\boxed{}}{4}$ or $5\\frac{\\boxed{}}{\\boxed{}}3$ then.',
  });
  const boxes = board.post().locator('mfrac > .box');
  await expect(boxes).toHaveCount(3);
  for (const box of await boxes.all()) {
    const { width = 0, height = 0 } = (await box.boundingBox()) ?? {};
    expect(width).toBeGreaterThan(height * 0.7);
    expect(width).toBeLessThan(height * 1.4);
  }
});

test('nothing lies on a box above or below it', async ({ board }) => {
  await board.show({
    body: 'It is $\\frac{\\boxed{x}}{\\boxed{12}}$ or $a \\overset{\\boxed{7}}{=} b$ then.',
  });
  const placeOf = async (sign: string) => {
    const place = await board.post().locator('.box, mo').filter({ hasText: sign }).boundingBox();
    if (!place) throw new Error('not drawn');
    return place;
  };
  const [over, under, above, equals] = [
    await placeOf('x'),
    await placeOf('12'),
    await placeOf('7'),
    await placeOf('='),
  ];
  expect(over.y + over.height).toBeLessThan(under.y + 1);
  // The sign itself is in the middle of its place.
  expect(above.y + above.height).toBeLessThan(equals.y + equals.height / 2);
});
