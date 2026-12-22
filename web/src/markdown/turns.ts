// The time to lay out one line, before it is wrapped, grows with the square of its turns of
// direction or worse: 7,000 hold WebKit for 1.7 seconds. An ordinary paragraph has a few dozen.
export const MAX_LINE_TURNS = 500;
// All lines of one text together: 64 KB of `a` and a Hebrew letter in turn have 21,000 and hold
// Chromium for a second. An ordinary list of short words and numbers of 64 KB has up to 9,300.
export const MAX_TEXT_TURNS = 10_000;

// Spaces, signs, marks and joiners take the direction of the letters around them: no turn.
// Brackets do count, because a browser looks for the other one of each pair.
const WITHOUT_DIRECTION = /[\s\p{Pc}\p{Pd}\p{Pi}\p{Pf}\p{Po}\p{S}\p{M}\u200b-\u200d]+/gu;

// From letters written from right to left, or a character that turns by force, to any other.
const RIGHT_TO_LEFT =
  '\\u0590-\\u08ff\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufb1d-\\ufdff\\ufe70-\\ufeff\\u{10800}-\\u{10fff}\\u{1e800}-\\u{1efff}';
const TURN = new RegExp(`[${RIGHT_TO_LEFT}][^${RIGHT_TO_LEFT}]`, 'gu');
const LAST_LETTER = /.$/su;

/** Counts how often a text, in one part or in many, turns from right-to-left to other writing. */
export class Turns {
  count = 0;
  private lastLetter = '';

  add(text: string): void {
    const letters = this.lastLetter + text.replace(WITHOUT_DIRECTION, '');
    this.count += letters.match(TURN)?.length ?? 0;
    this.lastLetter = LAST_LETTER.exec(letters)?.[0] ?? '';
  }

  endLine(): void {
    this.count = 0;
    this.lastLetter = '';
  }
}

export function turnsOf(text: string): number {
  const turns = new Turns();
  turns.add(text);
  return turns.count;
}
