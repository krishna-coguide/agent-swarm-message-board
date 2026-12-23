// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, type Page } from '@playwright/test';
import { hearFeeds, test } from './morning';

const FOLLOWING = '/s/atlas/following';
const place = (page: Page) => page.getByRole('region', { name: 'Following', exact: true });

test('Following is a place, also for who follows nothing singly', async ({ page, server }) => {
  await page.goto(FOLLOWING);
  // By then it has heard that there is no such feed.
  await hearFeeds(page, server);
  await expect.poll(() => server.calls.at(-1)?.type).not.toBe('subscriptions');
  await expect(place(page)).toBeVisible();
  await expect(page.getByText('Nothing at this address')).toHaveCount(0);
});

test('nothing is called a wrong address before the swarm has let her in', async ({
  page,
  server,
}) => {
  const held = Promise.withResolvers<boolean>();
  let isAsked = false;
  server.onHello = () => {
    isAsked = true;
    return held.promise;
  };
  await page.goto('/s/atlas/feed/evening');
  await expect.poll(() => isAsked).toBe(true);
  await expect(page.getByText('/s/atlas/feed/evening')).toHaveCount(0);
  held.resolve(true);
  await expect(page.getByText('/s/atlas/feed/evening')).toBeVisible();
});
