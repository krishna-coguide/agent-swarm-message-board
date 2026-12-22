import type { Block } from './tree';
import type { Answer, Question } from './worker';

// Counted bounds decide whether a post is drawn, so that it is the same on every machine. This is
// only a net below them: it frees the posts behind one that nobody foresaw, or whose colours take
// too long.
const NET_MS = 6_000;

let worker: Worker | undefined;
let isReady = false;
let lastAnswer: Promise<unknown> = Promise.resolve();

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
    const asked = (worker ??= new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
    }));
    let blocks: Block[] | undefined;
    let net: ReturnType<typeof setTimeout> | undefined;
    const giveUp = () => {
      clearTimeout(net);
      asked.terminate();
      worker = undefined;
      isReady = false;
      resolve(blocks);
    };
    const hangNet = () => {
      net = setTimeout(giveUp, NET_MS);
    };
    // Its file is not there, or is broken. The next post tries again.
    asked.onerror = giveUp;
    asked.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data === 'ready') {
        // Not before: on a slow line it would end the loading of each worker, and draw nothing.
        isReady = true;
        hangNet();
      } else if (data === 'done') {
        clearTimeout(net);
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
