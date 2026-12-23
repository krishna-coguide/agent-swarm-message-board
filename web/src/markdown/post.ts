// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { decodeHTMLStrict } from 'entities/decode';
import { common, createLowlight } from 'lowlight';
import type { MarkedToken, Token, Tokens } from 'marked';
import {
  canTurn,
  isUnbroken,
  MAX_BIRDS,
  MAX_CELLS,
  MAX_CHARACTERS,
  MAX_COLOURED,
  MAX_DEPTH,
  MAX_FORMULA,
  MAX_FORMULAS,
  MAX_IN_LINE,
  PAPER_TIMES,
} from './bounds';
import { type FormulaToken, withFormulas } from './dollars';
import { readFormula } from './formula';
import {
  apart,
  BLANK,
  hiddenIn,
  inPairs,
  isPlain,
  isRightToLeft,
  unturned,
  unturnedIn,
  withoutHidden,
} from './hidden';
import { type BlockToken, type InlineToken, lex, namesInPlain } from './lex';
import type {
  Block,
  Cell,
  Code,
  CodePart,
  Inline,
  LinkText,
  Phrase,
  Picture,
  Styled,
  Text,
  Written,
} from './tree';

const NO_DESCRIPTION = 'A picture without a description';
const LINE_BREAK = /<br\s*\/?>/i;
const REFERENCE = /&#?\w+;/g;
const ESCAPED_OR_REFERENCE = /\\([!-/:-@[-`{-~])|&#?\w+;/g;
// What ends a sentence or a part of it, in Arabic too.
const SIGNS = /^[.,;:!?)\]\u2026\u060c\u061b\u061f]+/;
// To a browser these are letters from right to left too: signs of Hebrew, Arabic and Syriac, and what
// counts and pays in N'Ko.
const TURNING_SIGNS = String.raw`[\u05be\u05c0\u05c3\u05c6\u05f3\u05f4\u0608\u060b\u060d\u061b\u061d-\u061f\u066d\u06d4\u06fd\u06fe\u0700-\u070d\u07c0-\u07c9\u07fe\u07ff\ufdfc]`;
const IS_TURNING_SIGN = new RegExp(TURNING_SIGNS, 'u');
const FIRST_LETTER = new RegExp(String.raw`\p{L}|${TURNING_SIGNS}`, 'u');
// Longer than this, the end of a link can be out of sight, and the site that stands there.
const LONG_LINK = 300;
const BLANKS = new RegExp(`[${BLANK}]`, 'gu');
// Between two spaces they would keep those apart.
const WITHOUT_WIDTH = /(^| )[\p{Default_Ignorable_Code_Point}\p{Cc}]+/gu;
// A browser draws them as nothing, so the words at both sides would become one.
const SPACE_WITHOUT_WIDTH = /[\v\f\x85\u2028\u2029]/g;
// Some files begin with a few lines for programs: title, date, tags. The last `---` would make a
// heading of them. A file can also begin with a rule, and then an empty line comes before the next.
const FRONT = /^---[ \t]*\r?\n(?=[\w-]+:)(?:[^\r\n]+\r?\n)+?---[ \t]*(?:\r?\n|$)/;
const SCHEME = /^[a-z][a-z\d+.-]*:/i;
const INVISIBLE = /\p{Default_Ignorable_Code_Point}|[^\P{C}\s]/u;

const lowlight = createLowlight(common);

type FileWord = Extract<Inline, { kind: 'file' }>;
type Coloured = ReturnType<typeof lowlight.highlight>['children'];

/**
 * One body as a tree. Throws if it is past a bound.
 *
 * Agents read the body and people see the tree, so nothing may be left out: what markdown
 * would swallow is drawn as text. Only the address of a link is shorter, it shows its site, and in a
 * file that of what did not come along is not drawn.
 */
export class Post {
  readonly blocks: Block[];
  private readonly mentions: Set<string>;
  /** Those that nobody has named so far, and those that still have no place of their own. */
  private readonly unnamed: Set<string>;
  private readonly unplaced: Set<string>;
  private readonly words: FileWord[] = [];
  private readonly plainCode: { block: Code; language: string }[] = [];
  private readonly times: number;
  private characters = 0;
  private birds = 0;
  private formulas = 0;
  private depth = 0;

  /** `files` are the names of those that go with the post. No two are alike. `isPaper`: the text is
   * one of them, and does not answer for the others. */
  constructor(
    body: string,
    mentions: string[],
    private readonly files: string[] = [],
    private readonly isPaper = false,
  ) {
    this.times = isPaper ? PAPER_TIMES : 1;
    this.mentions = new Set(mentions);
    this.unnamed = new Set(files);
    this.unplaced = new Set(files);
    const front = (isPaper && FRONT.exec(body)?.[0]) || '';
    const blocks = this.readBlocks(
      lex(body.slice(front.length).replace(SPACE_WITHOUT_WIDTH, ' '), MAX_CELLS * this.times, true),
    );
    if (front) {
      const code: Code = { ...this.text(front.trimEnd()), kind: 'code', isFront: true };
      settleLines([code], true);
      blocks.unshift(code);
    }
    for (const word of this.words) if (this.unplaced.delete(word.name)) word.isOnly = true;
    const rest = isPaper ? [] : [...this.unnamed].map((name) => ({ name, sentence: '' }));
    this.blocks = rest.length
      ? withFilesJoined([...blocks, { kind: 'files', files: rest }])
      : blocks;
  }

  get namesLanguage(): boolean {
    return this.plainCode.length > 0;
  }

  colourCode(): void {
    for (const { block, language } of this.plainCode) {
      block.coloured = this.readColours(lowlight.highlight(language, block.text).children);
      settleLines(textsInCode(block.coloured), true);
    }
  }

  private readBlocks(tokens: Token[]): Block[] {
    return this.nested(() =>
      withFilesJoined((tokens as BlockToken[]).flatMap((token) => this.readBlock(token))),
    );
  }

  private readBlock(token: BlockToken): Block[] {
    // Its blocks are drawn one after the other.
    if (this.isPaper && this.depth === 1) this.formulas = 0;
    switch (token.type) {
      case 'formula':
        return [this.readOwnFormula(token)];
      case 'space':
        return [];
      case 'def':
        return [this.readWritten(token.raw)];
      case 'text':
        return [{ kind: 'line', children: this.readWords(token.tokens ?? [token]) }];
      case 'checkbox':
        return [{ kind: 'line', children: this.readWords([token]) }];
      case 'paragraph':
        return this.readParagraph(token.tokens);
      case 'heading':
        return [{ kind: 'heading', level: token.depth, children: this.readWords(token.tokens) }];
      case 'blockquote':
        return [{ kind: 'quote', children: this.readBlocks(token.tokens) }];
      case 'hr':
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

  /** Pictures and files stand by themselves if nothing else is in their paragraph. */
  private readParagraph(tokens: Token[]): Block[] {
    const standing = tokens.filter((token) => token.type !== 'br' && token.raw.trim() !== '');
    const isAlone = (token: Token) => isPicture(token) || this.fileOf(token) !== undefined;
    if (!standing.length || !standing.every(isAlone)) {
      return [{ kind: 'paragraph', children: this.readWords(tokens) }];
    }
    const blocks: Block[] = [];
    for (const token of standing as (Tokens.Link | Tokens.Image)[]) {
      const last = blocks.at(-1);
      const name = this.fileOf(token);
      if (name === undefined) {
        const pictures = this.readPictures([token]);
        if (last?.kind === 'pictures') last.pictures.push(...pictures);
        else blocks.push({ kind: 'pictures', pictures });
      } else if (this.unplaced.delete(name)) {
        this.unnamed.delete(name);
        blocks.push({
          kind: 'files',
          files: [{ name, sentence: this.readSentence(token, name), hidden: hiddenOf(token) }],
        });
      } else {
        blocks.push({ kind: 'paragraph', children: this.readWords([token]) });
      }
    }
    return blocks;
  }

  private fileOf(token: Token): string | undefined {
    if (this.files.length === 0 || (token.type !== 'link' && token.type !== 'image')) return;
    if (isLiteral(token as Tokens.Link)) return;
    const { href } = token as Tokens.Link;
    const name = decode(href);
    return [href, name, name.replaceAll('%20', ' ')].find((one) => this.files.includes(one));
  }

  /** What stands in the brackets, letter for letter. The name alone says nothing about it. */
  private readSentence(token: Tokens.Link | Tokens.Image, name: string): string {
    // In one pass, or an `&amp;` that was typed with a backslash before it ends as `&`.
    const written = token.text.replace(
      ESCAPED_OR_REFERENCE,
      (found, sign?: string) => sign ?? decode(found),
    );
    const sentence = withoutGaps(written).trim();
    const all = this.text((sentence === name ? '' : sentence) + this.readTitle(token)).text;
    return apart([all.trim()]).join('');
  }

  private readTitle({ title, raw }: Tokens.Link | Tokens.Image): string {
    return title && raw.endsWith(')') ? ` "${withoutGaps(decode(title))}"` : '';
  }

  private readWritten(raw: string): Block {
    return {
      kind: 'written',
      children: settled(isUnbroken(raw) ? [this.unbroken(raw)] : this.readRaw(raw), true),
    };
  }

  private readList(token: Tokens.List): Block {
    if (!token.ordered) {
      return { kind: 'list', items: token.items.map((item) => this.readBlocks(item.tokens)) };
    }
    // `1. 1. 1.` asks to count. Any other numbers are drawn as they were written.
    const counts = token.items.every((item) => writtenNumber(item) === token.start);
    const items = token.items.map((item, index) => ({
      number: counts ? Number(token.start) + index : writtenNumber(item),
      children: this.readBlocks(item.tokens),
    }));
    const digits = items.reduce((most, { number }) => Math.max(most, `${number}`.length), 0);
    return { kind: 'numbered', digits, items };
  }

  private readTable(token: Tokens.Table): Block {
    const readRow = (cells: Tokens.TableCell[]): Cell[] =>
      cells.map((cell) => ({ align: cell.align, children: this.readWords(cell.tokens) }));
    return { kind: 'table', head: readRow(token.header), rows: token.rows.map(readRow) };
  }

  private readOwnFormula({ raw, tex }: Omit<FormulaToken, 'type'>): Block {
    this.formulas += 1;
    if (isUnbroken(raw) || this.formulas > MAX_FORMULAS) return this.readWritten(raw);
    this.addCharacters(raw.length);
    const code: Code = { kind: 'code', text: raw.trim() };
    settleLines([code], true);
    return readFormula(raw, tex, true) ?? code;
  }

  private readCode(token: Tokens.Code): Block[] {
    if (token.lang === 'math' && token.text.length <= MAX_FORMULA && !isUnbroken(token.text)) {
      const formula = readFormula(token.raw, token.text, true);
      if (formula) {
        this.addCharacters(token.raw.length);
        return [formula];
      }
    }
    this.addCharacters(token.text.length);
    const block: Code = { kind: 'code', text: token.text };
    settleLines([block], true);
    const info = token.lang ?? '';
    const language = info.split(/\s/)[0];
    if (language && lowlight.registered(language) && token.text.length <= MAX_COLOURED) {
      this.plainCode.push({ block, language });
    }
    if (info === '' || lowlight.registered(info)) return [block];
    return [this.readWritten(info), block];
  }

  private readColours(nodes: Coloured): CodePart[] {
    return this.nested(() =>
      joined(
        nodes.flatMap((node): CodePart[] => {
          if (node.type === 'text') return [{ kind: 'text', text: node.value }];
          if (node.type !== 'element') return [];
          const classes = [node.properties.className].flat().join(' ');
          return [{ kind: 'coloured', classes, children: this.readColours(node.children) }];
        }),
      ),
    );
  }

  /** All of a paragraph, a heading or a cell. */
  private readWords(tokens: Token[]): Inline[] {
    return settled(this.readInlines(tokens));
  }

  private readInlines(tokens: Token[]): Inline[] {
    return this.nested(() =>
      joined(
        (tokens as InlineToken[]).flatMap((token, at): Inline[] => {
          switch (token.type) {
            case 'unbroken':
              return [this.unbroken(token.raw)];
            case 'formula':
              return [this.readLineFormula(token)];
            case 'text': {
              // Only here, where marked has joined it: a lone star or bracket begins as a text of
              // its own. What follows decides too: `$A/$_B_` is none.
              const next = tokens[at + 1]?.raw.charAt(0) ?? '';
              return withFormulas(token.raw + next, token.raw.length).flatMap((part) =>
                typeof part === 'string' ? this.readText(part) : [this.readLineFormula(part)],
              );
            }
            case 'link':
            case 'image':
              return this.readLink(token);
            default:
              return this.readPhrase(token, (children) => this.readInlines(children));
          }
        }),
      ),
    );
  }

  private readLineFormula({ raw, tex }: FormulaToken): Inline {
    this.formulas += 1;
    if (this.formulas > MAX_FORMULAS) return this.text(raw);
    this.addCharacters(raw.length);
    return readFormula(raw, tex, false) ?? { kind: 'code', text: raw };
  }

  private readLink(token: Tokens.Link | Tokens.Image): Inline[] {
    const name = this.fileOf(token);
    if (name !== undefined) {
      this.unnamed.delete(name);
      const children = this.readLinkText(token.tokens);
      const title = this.readTitle(token);
      if (title) children.push(this.text(title));
      const isNamed = token.text === name;
      const word: FileWord = { kind: 'file', name, isNamed, children, hidden: hiddenOf(token) };
      this.words.push(word);
      return [word];
    }
    const url = webAddress(token);
    if (!url) return this.readBeside(token);
    const isLong = token.text.length > LONG_LINK;
    const children = isLiteral(token)
      ? [this.text(withoutGaps(token.text))]
      : this.readLinkText(token.tokens);
    if (token.type === 'image' && token.text.trim() === '') {
      children.push(this.text(NO_DESCRIPTION));
    }
    return [{ kind: 'link', isLong, children, ...this.readPlace(token, url) }];
  }

  /** In a file it can be a heading of its own, or a file that did not come along. Only the words of it
   * are of use here. In a post it stands as it was written, and so does what hides something. */
  private readBeside(token: Tokens.Link | Tokens.Image): Inline[] {
    if (!this.isPaper || SCHEME.test(decode(token.href)) || hiddenOf(token)) {
      return [this.text(token.raw)];
    }
    const title = this.text(this.readTitle(token));
    if (token.type === 'link') return [...this.readInlines(token.tokens), title];
    return [this.text(withoutGaps(decode(token.text)).trim() || NO_DESCRIPTION), title];
  }

  private readPictures(tokens: Token[]): Picture[] {
    return tokens.filter(isPicture).flatMap((token) => {
      const url = webAddress(token);
      if (!url) return [];
      // As it was written, marks and all: what stands there is also what is read aloud.
      const { text } = this.text(withoutGaps(decode(token.text)).trim() || NO_DESCRIPTION);
      return [{ description: apart([text]).join(''), ...this.readPlace(token, url) }];
    });
  }

  private readPlace(token: Tokens.Link | Tokens.Image, url: URL) {
    this.addCharacters(url.href.length + url.host.length);
    // A reference has its title at its definition. Drawn at each use, 64 KB would be megabytes.
    const title =
      token.title && token.raw.endsWith(')')
        ? this.text(unturned(withoutHidden(decode(token.title)))).text
        : '';
    return { address: url.href, site: url.host, title, hidden: hiddenOf(token) };
  }

  // Nothing in it may part the link from the site behind it.
  private readLinkText(tokens: Token[]): LinkText[] {
    const nodes = this.nested(() =>
      joined(
        (tokens as InlineToken[]).flatMap((token): LinkText[] => {
          switch (token.type) {
            case 'unbroken':
            case 'formula':
              return [this.text(token.raw)];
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
    for (const node of nodes) {
      if ('text' in node) node.text = withoutGaps(node.text);
      if (node.kind === 'mention') node.isInLink = true;
    }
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
        return [{ kind: token.type, children: readChildren(token.tokens) }];
      case 'codespan':
        return [{ kind: 'code', text: this.text(token.text).text }];
      case 'br':
        return [{ kind: 'break' }];
      case 'text':
        return this.readText(token.raw);
      case 'escape':
        return [this.text(token.text)];
      case 'checkbox':
        return [{ kind: 'box', text: this.text(token.checked ? '\u2611 ' : '\u2610 ').text }];
      default:
        return this.readRaw(token.raw);
    }
  }

  private readText(raw: string): Phrase[] {
    const text = decode(raw);
    const phrases: Phrase[] = [];
    let start = 0;
    for (const { name, start: sign, end } of namesInPlain(text)) {
      if (!this.mentions.has(name)) continue;
      if (sign > start) phrases.push(this.text(text.slice(start, sign)));
      this.birds += 1;
      phrases.push({
        kind: 'mention',
        name: this.text(name).text,
        hasBird: this.birds <= MAX_BIRDS,
        isInLink: false,
      });
      start = end;
    }
    if (start < text.length) phrases.push(this.text(text.slice(start)));
    return phrases;
  }

  private readRaw(raw: string): Phrase[] {
    return raw.split(LINE_BREAK).flatMap((part, index): Phrase[] => {
      if (index === 0) return [this.text(part)];
      return [{ kind: 'break' }, this.text(part)];
    });
  }

  private text(text: string): Text {
    this.addCharacters(text.length);
    return { kind: 'text', text };
  }

  private unbroken(text: string): Inline {
    return { kind: 'unbroken', text: this.text(text).text };
  }

  private addCharacters(count: number): void {
    this.characters += count;
    if (this.characters > MAX_CHARACTERS * this.times) throw new RangeError('too many characters');
  }

  private nested<Result>(read: () => Result): Result {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) throw new RangeError('nested too deep');
    const result = read();
    this.depth -= 1;
    return result;
  }
}

const isPicture = (token: Token): token is Tokens.Image =>
  token.type === 'image' && webAddress(token as Tokens.Image)?.protocol === 'https:';

function webAddress(token: Tokens.Link | Tokens.Image): URL | null {
  const url = URL.parse(isLiteral(token) ? token.href : decode(token.href));
  return url?.protocol === 'https:' || url?.protocol === 'http:' ? url : null;
}

/** A reference has its address and its title at its definition, and that is drawn too. */
function hiddenOf({ raw, href }: Tokens.Link | Tokens.Image): string | undefined {
  const found = hiddenIn(raw, href.includes('\u00ad'));
  return found.map(([run]) => run).join('') || undefined;
}

function withoutGaps(text: string): string {
  // Without its partner a mark could turn the site round.
  return inPairs([withoutHidden(text.replace(BLANKS, ' ')).replace(WITHOUT_WIDTH, '$1')]).join('');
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

function withFilesJoined(blocks: Block[]): Block[] {
  const result: Block[] = [];
  for (const block of blocks) {
    const last = result.at(-1);
    if (block.kind === 'files' && last?.kind === 'files') last.files.push(...block.files);
    else result.push(block);
  }
  return result;
}

/** Says how each text is drawn, which hangs on the whole paragraph. `keepsLines`: a line ends where it
 * was written to. */
function settled(paragraph: Inline[], keepsLines = false): Inline[] {
  // Each line has the direction of its own first letter.
  const lines: Inline[][] = [[]];
  for (const node of paragraph) {
    if (node.kind === 'break') lines.push([]);
    else lines.at(-1)?.push(node);
  }
  for (const line of lines) {
    const first = firstLetterOf(line);
    // In the box of a link it would have no say any more, and the line would run the other way.
    if (!IS_TURNING_SIGN.test(first)) takeSigns(line, isRightToLeft(first));
  }
  const isNeeded = textsIn(paragraph).some(({ text }) => isRightToLeft(text));
  settle(paragraph, keepsLines, isNeeded);
  const texts = textsIn(paragraph, true, true);
  // Code in it stands by itself, but not for a sign that goes on in it.
  const drawn = apart(texts.map((written) => written.drawn ?? written.text));
  for (const [at, written] of texts.entries()) setDrawn(written, drawn[at] ?? '');
  return withTurning(paragraph);
}

/** A line can end behind the box of a link, and a full stop would stand alone on the next one. So it
 * goes into the box, behind the site. From right to left that would be before the link: there it
 * goes to the end of the words, if they run the same way. Not to those of a file, whose name follows. */
function takeSigns(nodes: Inline[], isTurned: boolean): void {
  for (const [at, node] of nodes.entries()) {
    if (node.kind === 'strong' || node.kind === 'em' || node.kind === 'del') {
      takeSigns(node.children, isTurned);
    }
    const next = nodes[at + 1];
    if ((node.kind !== 'link' && node.kind !== 'file') || next?.kind !== 'text') continue;
    const [sign] = SIGNS.exec(next.text) ?? [];
    if (!sign || (node.kind === 'link' && node.title)) continue;
    if (!isTurned) node.sign = sign;
    else if (node.kind === 'link' && isRightToLeft(firstLetterOf(node.children))) {
      node.children.push({ kind: 'text', text: sign });
    } else continue;
    next.text = next.text.slice(sign.length);
  }
}

/** By it a browser decides which way they run. Links, code and names have no say in it. */
function firstLetterOf(nodes: Inline[]): string {
  const words = textsIn(nodes, false).map(({ text }) => text);
  return FIRST_LETTER.exec(words.join(''))?.[0] ?? '';
}

/** Links and code are isolated, each by itself. */
function settle(nodes: Inline[], keepsLines: boolean, isNeeded: boolean): void {
  const parts = nodes.flatMap(partsInLine);
  const isPlain = (part: Part) => part.kind === 'text' || part.kind === 'unbroken';
  settleLines(
    parts.filter((part) => isPlain(part) || part.kind === 'break'),
    keepsLines,
    isNeeded,
  );
  for (const part of parts) {
    if (part.kind === 'code') setDrawn(part, unturned(part.text));
    else if (isLink(part)) settle(part.children, keepsLines, isNeeded);
  }
}

type Part = Exclude<Inline, { kind: 'strong' | 'em' | 'del' | 'turning' }>;

const partsInLine = (node: Inline): Part[] => {
  if (isLink(node) || !('children' in node)) return [node];
  return node.children.flatMap(partsInLine);
};

/** A mark can have its partner in another text, but not in another line: where one ends, a browser
 * ends all that is open. */
function settleLines(
  parts: (Written | { kind: 'break' })[],
  keepsLines: boolean,
  isNeeded?: boolean,
): void {
  const texts = parts.filter((part) => 'text' in part);
  if (isPlain(texts.map(({ text }) => text).join(''))) return;
  const lines: { of: Written; text: string }[][] = [[]];
  for (const part of parts) {
    if (!('text' in part)) {
      lines.push([]);
      continue;
    }
    for (const [at, text] of (keepsLines ? part.text.split('\n') : [part.text]).entries()) {
      if (at) lines.push([]);
      lines.at(-1)?.push({ of: part, text });
    }
  }
  const drawn = new Map(texts.map((text) => [text, [] as string[]]));
  for (const line of lines) {
    const pieces = unturnedIn(
      line.map(({ text }) => text),
      isNeeded,
    );
    for (const [at, { of }] of line.entries()) drawn.get(of)?.push(pieces[at] ?? '');
  }
  for (const [text, pieces] of drawn) setDrawn(text, pieces.join('\n'));
}

function setDrawn(written: Written, drawn: string): void {
  if (drawn !== written.text) written.drawn = drawn;
}

const textsInCode = (parts: CodePart[]): Written[] =>
  parts.flatMap((part) => (part.kind === 'text' ? [part] : textsInCode(part.children)));

const textsIn = (nodes: Inline[], withLinks = true, withCode = false): Written[] =>
  nodes.flatMap((node) => {
    if (node.kind === 'text' || node.kind === 'unbroken') return [node];
    if (withCode && node.kind === 'code') return [node];
    if (!withLinks && isLink(node)) return [];
    return 'children' in node ? textsIn(node.children, withLinks, withCode) : [];
  });

/** Puts what can turn into a place of its own. If that is too much for one, the next begins on a new
 * line, and its first letter gives the direction anew. `isInside`: what stands around these can turn, and
 * so all code and names in them are isolated as well. */
function withTurning(nodes: Inline[], isInside = false): Inline[] {
  const canTurnHere = nodes.some(isTurning);
  for (const link of linksIn(nodes)) {
    // A box, and so its words are a paragraph of their own. They have no links in them.
    link.children = withTurning(link.children, canTurnHere) as LinkText[];
  }
  if (!canTurnHere && !isInside) return nodes;
  const groups = groupsOf(nodes);
  if (!canTurnHere && groups.length === 1) return nodes;
  return groups.map((children) => ({ kind: 'turning', isBlock: groups.length > 1, children }));
}

type Link = Extract<Inline, { kind: 'link' | 'file' }>;

const isLink = (node: Inline): node is Link => node.kind === 'link' || node.kind === 'file';

const linksIn = (nodes: Inline[]): Link[] =>
  nodes.flatMap((node) => {
    if (isLink(node)) return [node];
    return 'children' in node ? linksIn(node.children) : [];
  });

function isTurning(node: Inline): boolean {
  // Its title stands behind the box. A file that has gone leaves its words without one.
  if (node.kind === 'link') return canTurn(node.title);
  if ('children' in node) return node.children.some(isTurning);
  return 'text' in node && canTurn(('drawn' in node && node.drawn) || node.text);
}

/** All but the text itself. */
const sizeOf = (node: Inline): number =>
  'children' in node && node.kind !== 'link'
    ? node.children.reduce((sum, child) => sum + sizeOf(child), 1)
    : Number(node.kind !== 'text');

/** In each is no more than `MAX_IN_LINE`. What is bold over several is bold in each. */
function groupsOf(nodes: Inline[]): Inline[][] {
  const groups: Inline[][] = [];
  let size = Infinity;
  for (const part of nodes.flatMap(partsOf)) {
    const own = sizeOf(part);
    size += own;
    if (size > MAX_IN_LINE) {
      groups.push(takeHanging(groups.at(-1)));
      size = own;
    }
    groups.at(-1)?.push(part);
  }
  return groups;
}

/** Takes out of a group the letters that stand directly at what comes next. In Hebrew a word can begin
 * so, and no new line may tear it. */
function takeHanging(group: Inline[] = []): Inline[] {
  const last = group.at(-1);
  if (last?.kind !== 'text') return [];
  const halves = (text: string) => {
    const at = text.search(/\s(?=\S*$)/) + 1;
    return at ? [text.slice(0, at), text.slice(at)] : [text, ''];
  };
  const [words = '', hanging = ''] = halves(last.text);
  if (!hanging) return [];
  const [drawn, drawnHanging] = last.drawn === undefined ? [] : halves(last.drawn);
  group[group.length - 1] = { kind: 'text', text: words, ...(drawn !== undefined && { drawn }) };
  return [
    { kind: 'text', text: hanging, ...(drawnHanging !== undefined && { drawn: drawnHanging }) },
  ];
}

function partsOf(node: Inline): Inline[] {
  if (!('children' in node) || isLink(node) || sizeOf(node) <= MAX_IN_LINE) return [node];
  return groupsOf(node.children).map((children) => ({ ...node, children }));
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
