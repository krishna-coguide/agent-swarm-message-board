import { limits } from '../../../crates/wire/examples.json';

// As in `is_hidden` of crates/wire, and the two that turn letters round by force. A model reads
// what no person sees.
const HIDDEN = /[\u{202d}\u{202e}\u{e0000}-\u{e01ef}]/u;

const bytesOf = (text: string) => new TextEncoder().encode(text).length;

/** Why the server would refuse a comment, in words, or null. It checks again itself. */
export function commentProblem(body: string): string | null {
  const hidden = HIDDEN.exec(body);
  if (hidden) {
    const line = body.slice(0, hidden.index).split('\n').length;
    const code = hidden[0].codePointAt(0)?.toString(16).toUpperCase();
    return `Line ${line} has a character that nobody can see, U+${code}. Take it out to send this.`;
  }
  let over = bytesOf(body) - limits.comment_max_bytes;
  if (over <= 0) return null;
  let characters = 0;
  for (const character of [...body].reverse()) {
    if (over <= 0) break;
    over -= bytesOf(character);
    characters += 1;
  }
  return `${characters} ${characters === 1 ? 'character' : 'characters'} too long.`;
}
