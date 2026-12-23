// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

let isOlder = $state(false);

/** The server has another build of this page by now. This one goes on working, and loading it anew
 * is only offered. */
export const isUpdated = (): boolean => isOlder;

/** The build names each of its files by what is in it. */
const filesOf = (page: Document): string[] =>
  [...page.querySelectorAll('script[src^="/assets/"], link[rel=stylesheet][href^="/assets/"]')].map(
    (file) => file.getAttribute('src') ?? file.getAttribute('href') ?? '',
  );

/** Asked once each time the line is back: a server that was updated has dropped it. Without a true
 * answer nothing is said, nor for a page that is not ours, such as that of a proxy. */
export async function askForUpdate(): Promise<void> {
  const answer = await fetch('/index.html', { cache: 'no-store' }).catch(() => null);
  const text = answer?.ok ? await answer.text().catch(() => '') : '';
  const there = filesOf(new DOMParser().parseFromString(text, 'text/html'));
  const here = filesOf(document);
  if (there.length > 0) isOlder = there.some((file) => !here.includes(file));
}
