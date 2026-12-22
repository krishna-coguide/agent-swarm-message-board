import { expect, test } from '@playwright/test';

test('an address is followed without loading the page, and a reload loads it', async ({ page }) => {
  let loads = 0;
  page.on('load', () => (loads += 1));
  await page.goto('/else');
  await page.evaluate(() => navigation.navigate('/s/atlas/inbox').finished);
  await expect(page.getByText('No such page')).toBeHidden();
  await page.goBack();
  await expect(page.getByText('No such page')).toBeVisible();
  expect(loads).toBe(1);
  await page.reload();
  expect(loads).toBe(2);
});
