import { Marked, type Token, Tokenizer } from 'marked';
import { Bounds } from './bounds';

export function lex(body: string): Token[] {
  const cells = new Bounds();
  const marked = new Marked({
    // In each of these, false leaves the decision to marked and undefined means "not this".
    tokenizer: {
      def(source) {
        const isFootnote = /^ {0,3}\[\^/.test(source);
        return isFootnote ? undefined : false;
      },
      del(source) {
        return source.startsWith('~~') ? false : undefined;
      },
      table(source) {
        const table = this.rules.block.table.exec(source);
        if (!table) return undefined;
        const [all, head = '', delimiters = '', body = ''] = table;
        const columns = delimiters.replace(this.rules.other.tableAlignChars, '').split('|').length;
        const rows = body.trimEnd().split('\n');
        // marked fills short rows up to the header, so 64 KB can ask for 128 million cells.
        // Stopping the worker is too late for the memory: count before they are made. The rule
        // also finds a heading that is underlined. One column multiplies nothing.
        if (columns > 1) cells.addElements(columns * rows.length);
        const kept = rows.map((row) => keepSurplus(row, columns)).join('\n');
        const token = Tokenizer.prototype.table.call(this, `${head}\n${delimiters}\n${kept}`);
        // marked goes on behind what it finds in raw, so that must be the original.
        return token && { ...token, raw: all.trimEnd() };
      },
    },
  });
  return marked.lexer(body);
}

/** marked drops the cells beyond the header. With their pipes escaped the last cell has them. */
function keepSurplus(row: string, columns: number): string {
  let pipes = /^\s*\|/.test(row) ? -1 : 0;
  return row.replace(/(?<!\\)((?:\\\\)*)\|(?!\s*$)/g, (pipe, backslashes: string) => {
    pipes += 1;
    return pipes < columns ? pipe : `${backslashes}\\|`;
  });
}
