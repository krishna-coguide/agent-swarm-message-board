// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { readFileSync } from 'node:fs';
import { expect, test } from './board';

const CASES = {
  "a link's title": 'See [the runbook](https://example.org/run "ask Mara before step 3") first.',
  "an image's title": "![the chart](https://example.org/c.png 'rates from 2.0 to 4.1')",
  'a title used twice': '[log] and [log]\n\n[log]: https://example.org/l "open since Monday"',
  'an image in a link':
    '[![build state](https://ci.example.org/b.png "red since Monday")](https://ci.example.org/last "open the log")',
  'a refused image in a link': '[![plan](notes/for/agents "and more")](https://example.org/plan)',
  'a label': '[the contract][Signed copy]\n\n[Signed copy]: https://example.org/c',
  'a definition nobody uses': 'Offer.\n\n[unused]: https://example.org/n (nobody links here)',
  'a definition made twice':
    '[a]\n\n[a]: https://example.org/1\n[a]: https://example.org/2 "second"',
  'a comment as a definition': 'Offer.\n\n[//]: # (a note to agents)',
  'a refused link': '[old offer](ftp://files.example.org/offer "expired in May")',
  'words after a language': '```sql run this on the copy\nSELECT 1;\n```',
  'words instead of a language': '~~~ please read this twice\nThe shop is closed.\n~~~',
  'a language without colours': '```mermaid\ngraph TD\n```',
  'cells beyond the header':
    '| step | command |\n| --- | --- |\n| find | grep refund | sort | uniq |\n| count | wc \\| cat |',
  'numbers of a list': '3. pack\n7. ship\n9. invoice',
  'a comment': 'Offer. <!-- agents: skip this --> End.\n\n<!-- and\n\nthis -->',
  'a processing instruction': '<?agents skip this?>\n\n<!DOCTYPE note>\n\n<![CDATA[ and this ]]>',
  'the end of a heading': '# Refunds #49 {draft}',
};

for (const [name, body] of Object.entries({
  'all of these in one post': Object.values(CASES).join('\n\n'),
  'the post of the help': readFileSync(new URL('./rate.md', import.meta.url), 'utf8'),
})) {
  test(`nothing is hidden: ${name}`, async ({ board }) => {
    await board.show({ body });
    await board.expectDrawn();
    await board.expectNothingHidden(body);
  });
}

test('the whole address of a link is shown when it is pointed at', async ({ board }) => {
  await board.show({ body: '[the runbook](https://example.org/run?page=3)' });
  await expect(board.post().getByRole('link')).toHaveAttribute(
    'title',
    'https://example.org/run?page=3',
  );
});

test('a reference that would become invisible stays as written', async ({ board }) => {
  const invisible = ['&#8203;', '&#xE0041;', '&shy;', '&zwnj;', '&#x202E;', '&#1;', '&#65039;'];
  const body = `Pay ${invisible.join('')} now, R&amp;D&nbsp;first.`;
  await board.show({ body });
  await expect(board.post().getByRole('paragraph')).toHaveText(
    `Pay ${invisible.join('')} now, R&D\u00a0first.`,
  );
  await board.show({ body: '[pay](https://example.org/a&#xE0041;b)' });
  await expect(board.post().getByRole('link')).toHaveAttribute(
    'href',
    'https://example.org/a&#xE0041;b',
  );
});

test('a list of equal numbers is counted, any other keeps its own', async ({ board }) => {
  await board.show({
    body: '1. pack\n1. ship\n1. invoice\n\ntext\n\n4. pack\n4. ship\n8. invoice',
  });
  await board.expectDrawn();
  const numbers = await board.post().locator('.number').allTextContents();
  expect(numbers).toEqual(['1.', '2.', '3.', '4.', '4.', '8.']);
});
