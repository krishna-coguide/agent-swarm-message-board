import { read } from './reader';
import type { Item } from '../wire';
import type { Block, Inline } from './tree';

/** What a text says without its marks, on one line: as the opening of a row, but all of it. */
export async function plainOf(
  { body, files }: Pick<Item, 'body' | 'files'>,
  left: AbortSignal,
): Promise<string> {
  const names = files.map(({ name }) => name);
  const blocks = await read({ body, mentions: [], files: names }, left);
  return blocks ? wordsOf(blocks) : onOneLine(body);
}

export const wordsOf = (blocks: Block[]) => onOneLine(blocks.map(inBlock).join(' '));

const onOneLine = (text: string) => text.replace(/[\s\p{Cc}]+/gu, ' ').trim();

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
      return [block.head, ...block.rows]
        .flat()
        .map(({ children }) => inLine(children))
        .join(' ');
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
