import type { Block } from './tree';
import type { Answer, Question } from './worker';

const READING_MS = 1_000;

// One worker reads one post at a time, so a slow post costs the others at most READING_MS.
let worker: Promise<Worker | undefined> | undefined;
let lastAnswer: Promise<unknown> = Promise.resolve();

/** Gives the tree to draw, or undefined if the source must be shown. Never rejects. */
export function read(question: Question, left: AbortSignal): Promise<Block[] | undefined> {
  const answer = lastAnswer.then(() => (left.aborted ? undefined : ask(question)));
  lastAnswer = answer;
  return answer;
}

async function ask(question: Question): Promise<Block[] | undefined> {
  worker ??= startWorker();
  const idleWorker = await worker;
  if (!idleWorker) {
    worker = undefined;
    return undefined;
  }
  return new Promise((resolve) => {
    let blocks: Block[] | undefined;
    const clock = setTimeout(() => {
      idleWorker.terminate();
      worker = undefined;
      resolve(blocks);
    }, READING_MS);
    idleWorker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data !== 'idle') {
        blocks = data;
        return;
      }
      clearTimeout(clock);
      resolve(blocks);
    };
    idleWorker.postMessage(question);
  });
}

function startWorker(): Promise<Worker | undefined> {
  return new Promise((resolve) => {
    const starting = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    starting.onmessage = () => resolve(starting);
    starting.onerror = () => {
      starting.terminate();
      resolve(undefined);
    };
  });
}
