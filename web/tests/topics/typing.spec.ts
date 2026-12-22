import { expect, type Page, test } from '@playwright/test';

const page = (page: Page) => page.getByRole('region', { name: 'Topics' });
const field = (page: Page) => page.getByRole('textbox', { name: 'Search' });
const names = (of: Page) => page(of).locator('article h2 a').allTextContents();

async function open(at: Page, address: string): Promise<void> {
  await at.goto(`/topics/${address}`);
  await expect(page(at).getByRole('link', { name: 'accessibility', exact: true })).toBeVisible();
}

test('typing goes to the topic that fits best, and Enter opens it', async ({ page: at }) => {
  await open(at, '');
  await at.keyboard.press('/');
  await at.keyboard.type('web');
  const webhooks = page(at).getByRole('link', { name: 'webhooks', exact: true });
  await expect(webhooks).toBeInViewport();
  await expect(webhooks.locator('mark')).toHaveText('web');
  await expect(page(at).getByText('1 of 191')).toBeVisible();
  await field(at).press('Enter');
  await expect(at).toHaveURL(/\/topic\/webhooks$/);
});

test('a name nobody has: Enter searches the posts, Escape brings the page back', async ({
  page: at,
}) => {
  await open(at, '');
  await at.keyboard.press('/');
  await at.keyboard.type('invoicing');
  await expect(at.getByText('No topic is called invoicing')).toBeVisible();
  await field(at).press('Escape');
  await expect(field(at)).toHaveValue('');
  await expect(page(at).getByText('191', { exact: true })).toBeVisible();
  await at.keyboard.press('/');
  await at.keyboard.type('invoicing');
  await field(at).press('Enter');
  await expect(at).toHaveURL(/\?words=invoicing$/);
});

test('Back finds the page as it was left, also after a post on it was read', async ({
  page: at,
}) => {
  await open(at, '?case=free');
  await expect(page(at).locator('article')).not.toHaveCount(0);
  const before = await names(at);
  await page(at).locator('article p a').first().click();
  await expect(at.getByRole('region', { name: 'Open post' })).toContainText(
    'the customer you asked',
  );
  await at.goBack();
  await expect(page(at).locator('article')).toHaveCount(before.length);
  expect(await names(at)).toEqual(before);
});
