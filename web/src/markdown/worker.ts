import { Post } from './post';
import type { Block } from './tree';

export type Question = { body: string; mentions: string[] };

/**
 * 'idle' comes first, and again after each question. Before it come the trees that can be
 * drawn, the better one last: without colours, then with them. None means: show the source.
 */
export type Answer = Block[] | 'idle';

function answer(message: Answer): void {
  postMessage(message);
}

onmessage = ({ data }: MessageEvent<Question>) => {
  try {
    const post = new Post(data.body, data.mentions);
    answer(post.blocks);
    if (post.namesLanguage) {
      // The page has a copy of the plain tree, so this one can change.
      post.colourCode();
      answer(post.blocks);
    }
  } catch {
    // Past a bound, or too deep for marked or a grammar. What was answered so far stands.
  }
  answer('idle');
};

answer('idle');
