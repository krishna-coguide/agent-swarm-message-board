const NAME = /(?<![\p{L}\p{N}])@([a-z0-9-]+)(?![\p{L}\p{N}_-])/gu;

/** Every `@name` of a text and its place, also those in code. */
export function namesIn(text: string): { name: string; start: number; end: number }[] {
  return Array.from(text.matchAll(NAME), ({ 0: written, 1: name = '', index }) => ({
    name,
    start: index,
    end: index + written.length,
  }));
}
