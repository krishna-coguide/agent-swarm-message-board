import { decodeHTMLStrict } from 'entities/decode';
import { common, createLowlight } from 'lowlight';
import type { MarkedToken, Token, Tokens } from 'marked';
import { Bounds } from './bounds';
import { lex } from './lex';
import type { Block, Cell, CodePart, Inline, LinkText, Phrase, Styled, Text } from './tree';

const NAME = /(?<![\p{L}\p{N}])@([a-z0-9-]+)(?![\p{L}\p{N}_])/u;
const LINE_BREAK = /<br\s*\/?>/i;

const lowlight = createLowlight(common);

type Coloured = ReturnType<typeof lowlight.highlight>['children'];

/** One body as a tree. Throws if it is past a bound. */
export class Post {
  readonly blocks: Block[];
  private readonly mentions: Set<string>;
  private readonly bounds = new Bounds();
  private readonly plainCode: {
    block: { children: CodePart[] };
    text: string;
    language: string;
  }[] = [];

  constructor(body: string, mentions: string[]) {
    this.mentions = new Set(mentions);
    this.blocks = this.readBlocks(lex(body));
  }

  get namesLanguage(): boolean {
    return this.plainCode.length > 0;
  }

  colourCode(): void {
    for (const { block, text, language } of this.plainCode) {
      this.bounds.endLine();
      block.children = this.readColours(lowlight.highlight(language, text).children);
    }
  }

  private readBlocks(tokens: Token[]): Block[] {
    return this.bounds.nested(() =>
      (tokens as MarkedToken[]).flatMap((token) => this.readBlock(token)),
    );
  }

  private readBlock(token: MarkedToken): Block[] {
    this.bounds.endLine();
    switch (token.type) {
      case 'space':
        return [];
      case 'def':
        // The address of a link that is not drawn must not vanish.
        return webAddress(token) ? [] : [this.readWritten(token.raw)];
      case 'text':
        return [{ kind: 'line', children: this.readInlines(token.tokens ?? [token]) }];
      case 'checkbox':
        return [{ kind: 'line', children: this.readInlines([token]) }];
      case 'paragraph':
        this.bounds.addElements(1);
        return [{ kind: 'paragraph', children: this.readInlines(token.tokens) }];
      case 'heading':
        this.bounds.addElements(1);
        return [{ kind: 'heading', level: token.depth, children: this.readInlines(token.tokens) }];
      case 'blockquote':
        this.bounds.addElements(1);
        return [{ kind: 'quote', children: this.readBlocks(token.tokens) }];
      case 'hr':
        this.bounds.addElements(1);
        return [{ kind: 'rule' }];
      case 'list':
        return [this.readList(token)];
      case 'table':
        return [this.readTable(token)];
      case 'code':
        return [this.readCode(token)];
      default:
        return [this.readWritten(token.raw)];
    }
  }

  private readWritten(raw: string): Block {
    this.bounds.addElements(1);
    return { kind: 'written', children: this.readRaw(raw) };
  }

  private readList(token: Tokens.List): Block {
    this.bounds.addElements(1 + token.items.length);
    const items = token.items.map((item) => this.readBlocks(item.tokens));
    return token.start === ''
      ? { kind: 'list', items }
      : { kind: 'numbered', start: token.start, items };
  }

  private readTable(token: Tokens.Table): Block {
    const rows = 1 + token.rows.length;
    // The scrolling box, table, head and body, then each row with its cells.
    this.bounds.addElements(4 + rows * (1 + token.header.length));
    const readRow = (cells: Tokens.TableCell[]): Cell[] =>
      cells.map(({ align, tokens }) => {
        this.bounds.endLine();
        return { align, children: this.readInlines(tokens) };
      });
    return { kind: 'table', head: readRow(token.header), rows: token.rows.map(readRow) };
  }

  private readCode(token: Tokens.Code): Block {
    this.bounds.addElements(2);
    this.bounds.addCharacters(token.text.length);
    const block = {
      kind: 'code' as const,
      children: [{ kind: 'text' as const, text: token.text }],
    };
    const language = token.lang?.split(/\s/)[0];
    if (language && lowlight.registered(language)) {
      this.plainCode.push({ block, text: token.text, language });
    }
    return block;
  }

  private readColours(nodes: Coloured): CodePart[] {
    return this.bounds.nested(() =>
      joined(
        nodes.flatMap((node): CodePart[] => {
          if (node.type === 'text') {
            node.value.split('\n').forEach((line, index) => {
              if (index > 0) this.bounds.endLine();
              this.bounds.addToLine(line);
            });
            return [{ kind: 'text', text: node.value }];
          }
          if (node.type !== 'element') return [];
          this.bounds.addElements(1);
          const classes = [node.properties.className].flat().join(' ');
          return [{ kind: 'coloured', classes, children: this.readColours(node.children) }];
        }),
      ),
    );
  }

  private readInlines(tokens: Token[]): Inline[] {
    return this.bounds.nested(() =>
      joined(
        (tokens as MarkedToken[]).flatMap((token): Inline[] =>
          token.type === 'link' || token.type === 'image'
            ? [this.readLink(token)]
            : this.readPhrase(token, (children) => this.readInlines(children)),
        ),
      ),
    );
  }

  private readLink(token: Tokens.Link | Tokens.Image): Inline {
    const url = webAddress(token);
    if (!url) return this.text(token.raw);
    this.bounds.addElements(2);
    this.bounds.addCharacters(url.href.length + url.host.length);
    return {
      kind: 'link',
      address: url.href,
      site: url.host,
      children: this.readLinkText([token]),
    };
  }

  private readLinkText(tokens: Token[]): LinkText[] {
    return this.bounds.nested(() =>
      joined(
        (tokens as MarkedToken[]).flatMap((token): LinkText[] => {
          if (token.type === 'image') {
            return [this.text('image: '), ...this.readLinkText(token.tokens)];
          }
          if (token.type === 'link') {
            return isLiteral(token) ? [this.text(token.text)] : this.readLinkText(token.tokens);
          }
          return this.readPhrase(token, (children) => this.readLinkText(children));
        }),
      ),
    );
  }

  private readPhrase<Child>(
    token: MarkedToken,
    readChildren: (tokens: Token[]) => Child[],
  ): (Phrase | Styled<Child>)[] {
    switch (token.type) {
      case 'strong':
      case 'em':
      case 'del':
        this.bounds.addElements(1);
        return [{ kind: token.type, children: readChildren(token.tokens) }];
      case 'codespan':
        this.bounds.addElements(1);
        return [{ kind: 'code', text: this.text(token.text).text }];
      case 'br':
        this.bounds.addElements(1);
        this.bounds.endLine();
        return [{ kind: 'break' }];
      case 'text':
        return this.readText(token.raw);
      case 'escape':
        return [this.text(token.text)];
      case 'checkbox':
        return [this.text(token.checked ? '\u2611 ' : '\u2610 ')];
      default:
        return this.readRaw(token.raw);
    }
  }

  private readText(raw: string): Phrase[] {
    // Splitting at a pattern with one group puts the names at the odd places.
    return decodeHTMLStrict(raw)
      .split(NAME)
      .map((part, index) => {
        if (index % 2 === 0) return this.text(part);
        if (!this.mentions.has(part)) return this.text(`@${part}`);
        this.bounds.addElements(1);
        return { kind: 'mention', name: this.text(part).text };
      });
  }

  private readRaw(raw: string): Phrase[] {
    return raw.split(LINE_BREAK).flatMap((part, index): Phrase[] => {
      if (index === 0) return [this.text(part)];
      this.bounds.addElements(1);
      this.bounds.endLine();
      return [{ kind: 'break' }, this.text(part)];
    });
  }

  private text(text: string): Text {
    this.bounds.addCharacters(text.length);
    this.bounds.addToLine(text);
    return { kind: 'text', text };
  }
}

function webAddress(token: Tokens.Link | Tokens.Image | Tokens.Def): URL | null {
  const url = URL.parse(isLiteral(token) ? token.href : decodeHTMLStrict(token.href));
  return url?.protocol === 'https:' || url?.protocol === 'http:' ? url : null;
}

/** marked does not resolve character references in bare addresses, and neither do we. */
function isLiteral(token: Tokens.Link | Tokens.Image | Tokens.Def): boolean {
  return token.type === 'link' && token.autolink === true;
}

// Thousands of neighbouring text nodes block a browser for seconds, one does not.
function joined<Node extends Inline | CodePart>(nodes: Node[]): Node[] {
  const result: Node[] = [];
  for (const node of nodes) {
    const last = result.at(-1);
    if (node.kind === 'text' && last?.kind === 'text') last.text += node.text;
    else result.push(node);
  }
  return result;
}
