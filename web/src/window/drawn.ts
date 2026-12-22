/** The reader gives up a text after 6 s, so by then another way has failed. */
const LONGEST_MS = 10_000;

/** Calls `then` once every text in the box is drawn. For what is hidden until then: no ResizeObserver
 * can say it, because WebKit draws no frame for what cannot be seen, and without a frame it reports no
 * size. If a text never comes `then` is called all the same, or it would stay hidden for good. */
export function onceDrawn(box: HTMLElement, then: () => void): () => void {
  let frame = 0;
  const look = () => {
    if (!box.querySelector('.first, .markdown:empty')) finish();
  };
  // Not in the middle of drawing, because `then` changes the page.
  const soon = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(look);
  };
  const watcher = new MutationObserver(soon);
  const net = setTimeout(() => finish(), LONGEST_MS);
  const stop = () => {
    watcher.disconnect();
    clearTimeout(net);
    cancelAnimationFrame(frame);
  };
  function finish(): void {
    stop();
    then();
  }
  watcher.observe(box, { childList: true, subtree: true });
  soon();
  return stop;
}
