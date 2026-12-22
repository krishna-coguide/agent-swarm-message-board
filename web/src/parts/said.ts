import type { Listed } from '../wire';

/** What a row says in one line. A comment can be nothing but files, and then says how many. */
export function saidIn({ kind, opening, files }: Listed): string {
  if (kind.type === 'post') return kind.title;
  if (opening) return opening;
  return files ? `${files} ${files === 1 ? 'file' : 'files'}` : 'A comment without words';
}
