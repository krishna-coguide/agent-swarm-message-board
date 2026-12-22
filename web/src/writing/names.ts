// As `names_in_plain` of crates/server, which decides whom a text tells. Everything that follows the
// sign belongs to the name, so `@Heron` and `@heron_ops` are names too, only nobody has them.
const NAME = /(?<![\p{Alphabetic}\p{N}])@([\p{Alphabetic}\p{N}_-]+)/gu;
const WORD = /\P{White_Space}+/gu;

/** Every `@name` of a text without marks, and its place. */
export function namesInPlain(text: string): { name: string; start: number; end: number }[] {
  return Array.from(text.matchAll(WORD)).flatMap(({ 0: word, index: wordStart }) =>
    // The rest is a web address, and an `@` in it is no name.
    Array.from((word.split('://', 1)[0] ?? '').matchAll(NAME), ({ 0: sign, 1: name, index }) => ({
      name: name ?? '',
      start: wordStart + index,
      end: wordStart + index + sign.length,
    })),
  );
}
