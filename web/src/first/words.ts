import type { Item, Listed } from '../wire';

/** What somebody said: the title of a post, or the comment. */
export const wordsOf = ({ kind, body }: Item | Listed): string =>
  kind.type === 'post' ? kind.title : (body ?? '');
