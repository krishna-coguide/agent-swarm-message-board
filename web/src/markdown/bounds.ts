import { MAX_LINE_TURNS, Turns } from './turns';

// Drawing cannot be stopped, so what is drawn is bounded.
const MAX_ELEMENTS = 5_000;
// UTF-16 units of text and addresses together. One byte of a body gives at most four of them,
// so 65,536 bytes stay under 262,144, unless a reference link repeats its address at each use.
const MAX_CHARACTERS = 300_000;
const MAX_DEPTH = 100;

/** Counts what one post needs and throws as soon as it is too much. */
export class Bounds {
  private elements = 0;
  private characters = 0;
  private depth = 0;
  private readonly turns = new Turns();

  addElements(count: number): void {
    this.elements += count;
    if (this.elements > MAX_ELEMENTS) throw new RangeError('too many elements');
  }

  addCharacters(count: number): void {
    this.characters += count;
    if (this.characters > MAX_CHARACTERS) throw new RangeError('too many characters');
  }

  addToLine(text: string): void {
    this.turns.add(text);
    if (this.turns.count >= MAX_LINE_TURNS)
      throw new RangeError('too many turns of direction in one line');
  }

  endLine(): void {
    this.turns.endLine();
  }

  nested<Result>(read: () => Result): Result {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) throw new RangeError('nested too deep');
    const result = read();
    this.depth -= 1;
    return result;
  }
}
