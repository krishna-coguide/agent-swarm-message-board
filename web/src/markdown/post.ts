import { decodeHTMLStrict } from 'entities/decode';
import { common, createLowlight } from 'lowlight';
import type { MarkedToken, Token, Tokens } from 'marked';
import { Bounds } from './bounds';
import { lex } from './lex';
import { MAX_TEXT_TURNS, turnsOf } from './turns';
import type { Block, Cell, CodePart, Inline, LinkText, Phrase, Styled, Text } from './tree';

const NAME = /(?<![\p{L}\p{N}])@([a-z0-9-]+)(?![\p{L}\p{N}_-])/u;
const LINE_BREAK = /<br\s*\/?>/i;
const REFERENCE = /&#?\w+;/g;
// Longer than this, the end of a link can be out of sight, and the site that stands there.
const LONG_LINK = 300;
// They have a width and no ink, and a browser does not close them up as it does spaces.
const BLANK = /[\s\u2800\u3164\uffa0\u115f\u1160]/g;
// Between two spaces they would keep those apart.
const WITHOUT_WIDTH = /(^| )[\p{Default_Ignorable_Code_Point}\p{Cc}]+/gu;
// A browser draws them as nothing, so the words at both sides would become one.
const SPACE_WITHOUT_WIDTH = /[\v\f\x85\u2028\u2029]/g;
const INVISIBLE = /\p{Default_Ignorable_Code_Point}|[^\P{C}\s]/u;

const lowlight = createLowlight(common);

type Coloured = ReturnType<typeof lowlight.highlight>['children'];

/**
 * One body as a tree. Throws if it is past a bound.
 *
 * Agents read the body and people see the tree, so nothing may be left out: what markdown
 * would swallow is drawn as text. Only the address of a link is shorter, it shows its site.
 */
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
    this.blocks = this.readBlocks(lex(body.replace(SPACE_WITHOUT_WIDTH, ' ')));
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
        return [this.readWritten(token.raw)];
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
        return this.readCode(token);
      default:
        return [this.readWritten(token.raw)];
    }
  }

  private readWritten(raw: string): Block {
    this.bounds.addElements(1);
    return { kind: 'written', children: this.readRaw(raw) };
  }

  private readList(token: Tokens.List): Block {
    // A number is an element too.
    this.bounds.addElements(1 + token.items.length * (token.ordered ? 2 : 1));
    if (!token.ordered) {
      return { kind: 'list', items: token.items.map((item) => this.readBlocks(item.tokens)) };
    }
    // `1. 1. 1.` asks to count. Any other numbers are drawn as they were written.
    const counts = token.items.every((item) => writtenNumber(item) === token.start);
    const items = token.items.map((item, index) => ({
      number: counts ? Number(token.start) + index : writtenNumber(item),
      children: this.readBlocks(item.tokens),
    }));
    return { kind: 'numbered', items };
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

  private readCode(token: Tokens.Code): Block[] {
    // The scrolling box, pre and code.
    this.bounds.addElements(3);
    this.bounds.addCharacters(token.text.length);
    const block = {
      kind: 'code' as const,
      children: [{ kind: 'text' as const, text: token.text }],
    };
    const info = token.lang ?? '';
    const language = info.split(/\s/)[0];
    const turnsTooOften = turnsOf(token.text) >= MAX_TEXT_TURNS;
    if (language && lowlight.registered(language) && !turnsTooOften) {
      this.plainCode.push({ block, text: token.text, language });
    }
    if (info === '' || lowlight.registered(info)) return [block];
    this.bounds.addElements(1);
    return [{ kind: 'info', text: this.text(info).text }, block];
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
    const isLong = token.text.length > LONG_LINK;
    this.bounds.addElements(3 + (isLong ? 1 : 0) + (token.title ? 1 : 0));
    this.bounds.addCharacters(url.href.length + url.host.length);
    const children = isLiteral(token)
      ? [this.text(withoutGaps(token.text))]
      : this.readLinkText(token.tokens);
    if (token.type === 'image') children.unshift(this.text('image: '));
    return {
      kind: 'link',
      address: url.href,
      site: url.host,
      isLong,
      title: token.title ? this.text(decode(token.title)).text : '',
      children,
    };
  }

  // Nothing in it may part the link from the site behind it.
  private readLinkText(tokens: Token[]): LinkText[] {
    const nodes = this.bounds.nested(() =>
      joined(
        (tokens as MarkedToken[]).flatMap((token): LinkText[] => {
          switch (token.type) {
            // Nobody could point at the address of a link in a link, so it is shown as written.
            case 'link':
            case 'image':
            case 'html':
              return [this.text(token.raw)];
            case 'br':
              return [this.text(' ')];
            default:
              return this.readPhrase(token, (children) => this.readLinkText(children));
          }
        }),
      ),
    );
    for (const node of nodes) if ('text' in node) node.text = withoutGaps(node.text);
    return nodes;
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
    return decode(raw)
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

function webAddress(token: Tokens.Link | Tokens.Image): URL | null {
  const url = URL.parse(isLiteral(token) ? token.href : decode(token.href));
  return url?.protocol === 'https:' || url?.protocol === 'http:' ? url : null;
}

function withoutGaps(text: string): string {
  // The last one has no ink, but ends an isolation: the text could then turn the site round.
  return text.replace(BLANK, ' ').replace(WITHOUT_WIDTH, '$1').replaceAll('\u2069', '');
}

function writtenNumber(item: Tokens.ListItem): number {
  return Number.parseInt(item.raw.trimStart(), 10);
}

/** marked does not resolve character references in bare addresses, and neither do we. */
function isLiteral(token: Tokens.Link | Tokens.Image): boolean {
  return token.type === 'link' && token.autolink === true;
}

/** `&amp;` as the character it names. One that nobody could see stays as it was written. */
function decode(text: string): string {
  return text.replace(REFERENCE, (reference) => {
    const character = decodeHTMLStrict(reference);
    return INVISIBLE.test(character) ? reference : character;
  });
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
