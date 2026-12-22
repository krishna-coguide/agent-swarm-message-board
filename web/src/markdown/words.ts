import type { Block, Inline } from './tree';

/** Stands where a block, an item or a row ends, as in an `opening`. After a colon a space does. */
const END = ' · ';

export const wordsOf = (blocks: Block[]) => joined(blocks.map(inBlock));

const joined = (parts: string[]) =>
  parts.map(onOneLine).filter(Boolean).join(END).replaceAll(`:${END}`, ': ');

export const onOneLine = (text: string) => text.replace(/[\s\p{Cc}]+/gu, ' ').trim();

function inBlock(block: Block): string {
  switch (block.kind) {
    case 'paragraph':
    case 'line':
    case 'written':
    case 'heading':
      return inLine(block.children);
    case 'pictures':
      return block.pictures.map(({ description }) => description).join(' ');
    case 'list':
      return wordsOf(block.items.flat());
    case 'numbered':
      return wordsOf(block.items.flatMap(({ children }) => children));
    case 'files':
      return block.files.map(({ name, sentence }) => sentence || name).join(' ');
    case 'quote':
      return wordsOf(block.children);
    case 'table':
      return joined(
        [block.head, ...block.rows].map((row) =>
          row.map(({ children }) => inLine(children)).join(' '),
        ),
      );
    case 'code':
      return block.text;
    case 'rule':
      return '';
  }
}

// Marks can stand in the middle of a word, so nothing comes between.
const inLine = (inlines: Inline[]): string => inlines.map(inPhrase).join('');

function inPhrase(inline: Inline): string {
  switch (inline.kind) {
    case 'text':
    case 'code':
    case 'unbroken':
      return inline.text;
    case 'mention':
      return `@${inline.name}`;
    case 'break':
      return ' ';
    default:
      return inLine(inline.children);
  }
}
