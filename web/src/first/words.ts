import { splitPieces } from '../parts/fileLine';
import type { Item, Listed } from '../wire';

/** What somebody said: the title of a post, or the comment. */
export const wordsOf = ({ kind, body }: Item | Listed): string =>
  kind.type === 'post' ? kind.title : (body ?? '');

/** The same without its pictures. If it is nothing else, what the first one shows. */
export function spokenIn(item: Item): string {
  const names = item.files.map(({ name }) => name);
  const { texts, files } = splitPieces(wordsOf(item), names);
  return texts.find(Boolean) ?? (files[0]?.words || files[0]?.name || '');
}
