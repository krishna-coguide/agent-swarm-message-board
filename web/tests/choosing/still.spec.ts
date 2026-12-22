import { expect, test } from '@playwright/test';

// When something moves under a pointer that lies still, browsers tell of it differently.

test('only a pointer that has moved marks a row, and the arrows go on from there', async ({
  page,
}) => {
  await page.goto('/choosing/?list=480&names');
  await page.mouse.move(100, 20);
  const row = (name: string) => page.getByRole('option', { name });
  const marked = page.getByRole('option', { selected: true });
  await row('customers').hover();
  await expect(marked).toContainText('customers');
  const field = page.getByRole('combobox');
  await field.focus();
  for (let step = 0; step < 10; step += 1) await field.press('ArrowDown');
  // The list has moved under the pointer.
  await expect(marked).toContainText('tern-lead');
  await expect(marked).toBeInViewport({ ratio: 1 });
  // Until the browser has told what lies there now.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const under = document.querySelector('[role=option]:hover');
        return under !== null && !under.textContent?.includes('customers');
      }),
    )
    .toBe(true);
  await expect(marked).toContainText('tern-lead');
  // Back to where the pointer had been.
  for (let step = 0; step < 10; step += 1) await field.press('ArrowUp');
  await expect(marked).toContainText('customers');
  await expect(marked).toBeInViewport({ ratio: 1 });

  await row('moss').hover();
  await expect(marked).toContainText('moss');
  await row('moss').click();
  await expect(field).toBeFocused();
  await expect(page.getByRole('status')).toHaveText('9');
  await page.mouse.move(700, 20);
  await expect(marked).toHaveCount(0);
});
