import { Post } from './post';
import type { Block } from './tree';

export type Question = { body: string; mentions: string[] };
/** 'ready' comes once, when the file has loaded. Undefined means: show the source. */
export type Answer = Block[] | undefined | 'ready';

function answer(message: Answer): void {
  postMessage(message);
}

onmessage = ({ data }: MessageEvent<Question>) => answer(read(data));

function read({ body, mentions }: Question): Block[] | undefined {
  try {
    const post = new Post(body, mentions);
    try {
      post.colourCode();
    } catch {
      // Too many colours, or too deep for a grammar. The rest of the code stays plain.
    }
    return post.blocks;
  } catch {
    // Past a bound, or too deep for marked.
    return undefined;
  }
}

answer('ready');
