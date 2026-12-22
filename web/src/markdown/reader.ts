// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Block } from './tree';
import type { Answer, Question } from './worker';
import FILE from './worker?worker&url';

// Counted bounds decide whether a post is drawn, so that it is the same on every machine. This is
// only a net below them: it frees the posts behind one that nobody foresaw, or whose colours take
// too long. It counts seconds one by one, because a page that has slept has not waited: a single
// timer would be over at once when a phone wakes up.
const NET_SECONDS = 6;

/** Said to the window when the worker's file is not there, and not for want of a connection. */
export const FILE_GONE = 'filegone';

let worker: Worker | undefined;
let isReady = false;
let lastAnswer: Promise<unknown> = Promise.resolve();

/** Starts the worker. The page does so at once: after an update the server no longer has its file,
 * and a second one comes out of the browser's cache. */
export function startReader(): Worker {
  const started = new Worker(FILE, { type: 'module' });
  worker = started;
  isReady = false;
  started.onmessage = () => (isReady = true);
  started.onerror = () => (worker = undefined);
  return started;
}

/** Gives the tree to draw, or undefined if the source must be shown. Never rejects. */
export function read(question: Question, left: AbortSignal): Promise<Block[] | undefined> {
  // One worker reads one post at a time.
  const answer = lastAnswer.then(() => (left.aborted ? undefined : ask(question)));
  // Nothing of a post is kept here once it is read.
  lastAnswer = answer.then(() => undefined);
  return answer;
}

function ask(question: Question): Promise<Block[] | undefined> {
  return new Promise((resolve) => {
    const asked = worker ?? startReader();
    let blocks: Block[] | undefined;
    let net: ReturnType<typeof setInterval> | undefined;
    const giveUp = () => {
      clearInterval(net);
      asked.terminate();
      worker = undefined;
      if (isReady) return resolve(blocks);
      // Its file is not there, or is broken: not the fault of the post, which stands as it was
      // written until the page is loaded again. The next one tries again.
      resolve(asWritten(question));
      void sayIfGone();
    };
    const hangNet = () => {
      let seconds = 0;
      net = setInterval(() => {
        seconds += 1;
        if (seconds === NET_SECONDS) giveUp();
      }, 1_000);
    };
    asked.onerror = giveUp;
    asked.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data === 'ready') {
        // Not before: on a slow line it would end the loading of each worker, and draw nothing.
        isReady = true;
        hangNet();
      } else if (data === 'done') {
        clearInterval(net);
        resolve(blocks);
        blocks = undefined;
      } else {
        blocks = data;
      }
    };
    if (isReady) hangNet();
    asked.postMessage(question);
  });
}

/** Without a connection nobody knows. `navigator.onLine` would not say: it can be false on a line that
 * is up. */
async function sayIfGone(): Promise<void> {
  const answer = await fetch(FILE).catch(() => null);
  if (answer?.status === 404) dispatchEvent(new Event(FILE_GONE));
}

const asWritten = ({ body, files }: Question): Block[] => [
  { kind: 'written', children: [{ kind: 'unbroken', text: body }] },
  ...files.map((name): Block => ({ kind: 'files', files: [{ name, sentence: '' }] })),
];
