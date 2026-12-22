import { Post } from './post';
import type { Block } from './tree';

/** `files` are the names of those that go with the post. `isPaper`: the text is one of them. */
export type Question = { body: string; mentions: string[]; files: string[]; isPaper?: boolean };
/**
 * 'ready' comes once, when the file has loaded, and 'done' after each question. Before it come
 * the trees that can be drawn, the better one last: without colours, then with them. None means:
 * show the source.
 */
export type Answer = Block[] | 'ready' | 'done';

function answer(message: Answer): void {
  postMessage(message);
}

onmessage = ({ data }: MessageEvent<Question>) => {
  try {
    const post = new Post(data.body, data.mentions, data.files, data.isPaper);
    answer(post.blocks);
    if (post.namesLanguage) {
      // Some grammars take minutes for text that is no code. The page has a copy of the plain
      // tree, so this one can change.
      post.colourCode();
      answer(post.blocks);
    }
  } catch {
    // Past a bound, or too deep for marked or a grammar. What was answered so far stands.
  }
  answer('done');
};

answer('ready');
