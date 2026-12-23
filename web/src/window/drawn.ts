// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** Drawn within about a tenth of a second. What takes longer would be out of sight for too long. */
export const isShort = (body: string) => body.length < 2_000;

/** The reader gives up a text after 6 s, so by then another way has failed. */
const LONGEST_MS = 10_000;

/** Calls `then` once every text in the box is drawn. For what is hidden until then: no ResizeObserver
 * can say it, because WebKit does not report the size of what cannot be seen, and nothing waits for a
 * frame, which can come seconds late on a slow machine. If a text never comes `then` is called all the
 * same, or it would stay hidden for good. */
export function onceDrawn(box: HTMLElement, then: () => void): () => void {
  const look = () => {
    if (!box.querySelector('.first, .markdown:empty')) finish();
  };
  // It calls after the drawing, not in the middle of it, so `then` may change the page.
  const watcher = new MutationObserver(look);
  const first = setTimeout(look);
  const net = setTimeout(() => finish(), LONGEST_MS);
  const stop = () => {
    watcher.disconnect();
    clearTimeout(net);
    clearTimeout(first);
  };
  function finish(): void {
    stop();
    then();
  }
  watcher.observe(box, { childList: true, subtree: true });
  return stop;
}
