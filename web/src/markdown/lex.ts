import { Marked, type Token } from 'marked';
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
      // marked fills short rows up to the header, so 64 KB can ask for 128 million cells.
      // Stopping the worker is too late for the memory: count before they are made.
      table(source) {
        const table = this.rules.block.table.exec(source);
        if (table) {
          const [, , delimiters = '', rows = ''] = table;
          const columns = delimiters.replace(this.rules.other.tableAlignChars, '').split('|');
          // The rule also finds a heading that is underlined. One column multiplies nothing.
          if (columns.length > 1) {
            cells.addElements(columns.length * rows.trimEnd().split('\n').length);
          }
        }
        return false;
      },
    },
  });
  return marked.lexer(body);
}
