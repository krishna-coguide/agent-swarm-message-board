import { readFileSync } from 'node:fs';
import { expect, test } from './board';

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
    { id: 'small', body: '$x$ '.repeat(10_900) },
    { id: 'next', body: 'The next one: $n + 1$.' },
  );
  await expect(board.post('broken').locator('math')).toHaveText(['x2', 'y2']);
  await expect(board.post('broken').locator('code')).toHaveText('$\\frac{$');
  await expect(board.post('deep').locator('code')).toHaveCount(75);
  await expect(board.post('copying').locator('math')).toHaveText('z2');
  await expect(board.post('small').locator('math')).toHaveCount(10_900);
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
  ];
  await board.show(...rooms.map((room, at) => ({ id: `${at}`, body: `Pay $x${room}7$ coins.` })), {
    id: '5',
    body: `$$\\begin{matrix}x${'&'.repeat(60)}7\\end{matrix}$$`,
  });
  for (const id of ['0', '1', '2', '3', '4', '5']) {
    const [from, to] = await Promise.all(
      ['x', '7'].map((sign) => board.post(id).getByText(sign, { exact: true }).boundingBox()),
    );
    if (!from || !to) throw new Error('not drawn');
    expect(to.x, id).toBeGreaterThan(from.x + from.width - 1);
    expect(to.x, id).toBeLessThan(from.x + 80);
    expect(Math.abs(to.y - from.y), id).toBeLessThan(10);
  }
});
