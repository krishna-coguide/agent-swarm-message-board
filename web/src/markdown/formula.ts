// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import temml from 'temml';
import { MAX_COPIES, MAX_FILLED, MAX_LEVELS, mostElements } from './bounds';
import { BLANK, countIn, unturnedIn } from './hidden';
import type { Formula, Look, Part, Setting, Sign, SignStyle } from './tree';

// What Temml makes. It calls the function that gives it unstable: a test holds its shape.
type Node = {
  type?: string;
  text?: string;
  href?: string;
  attributes?: Record<string, unknown>;
  style?: Record<string, unknown>;
  classes?: string[];
  children?: Node[];
};

const COMMAND = /\\([a-zA-Z@]+|[^])/g;

// Whatever stands in them can vanish: arguments that nobody sees, and names of one's own.
const HIDING = new Set(
  (
    'phantom hphantom vphantom mathchoice TextOrMath def gdef edef xdef let futurelet global long ' +
    'newcommand renewcommand providecommand definecolor ref eqref matrix prescript tmspace'
  ).split(' '),
);
// They build their content two and three times: twenty in each other are millions of elements before
// anybody can count them.
const COPYING = new Set('mathllap llap equilibriumRight equilibriumLeft cancelto'.split(' '));

/** Null if it stands as it was written: Temml cannot draw it, it is past a bound, or something in it
 * would not be seen. */
export function readFormula(raw: string, tex: string, isOwn: boolean): Formula | null {
  if (countIn(raw, true)) return null;
  const labels: string[] = [];
  // In formulas nothing is written from right to left but words, and those turn by themselves.
  const unnamed = unturnedIn([tex], false)
    .join('')
    .replace(/\\label\s*\{[^{}]*\}|\\[^]/g, (found) => {
      if (!found.startsWith('\\label')) return found;
      labels.push(found);
      return '';
    });
  // Temml has lines only in a table: a `\\\\` without one would run two of them into each other.
  const inLines = `\\begin{darray}{l}${unnamed}\\end{darray}`;
  const signs =
    signsOf(unnamed, isOwn) ?? (unnamed.includes('\\\\') ? signsOf(inLines, isOwn) : null);
  // One of nothing would join what stands beside it: `5$^{}$3` would read 53.
  if (!signs?.some(hasSign)) return null;
  const rows = rowsOf(signs);
  return {
    kind: 'formula',
    text: raw.trim(),
    rows,
    isApart: isOwn || rows.some(isLong),
    label: labels.join(' '),
  };
}

export function signsOf(tex: string, isOwn: boolean): Part[] | null {
  const names = Array.from(tex.matchAll(COMMAND), ([, name = '']) => name);
  if (names.some((name) => HIDING.has(name) || name.includes('@'))) return null;
  if (names.filter((name) => COPYING.has(name)).length > MAX_COPIES) return null;
  const rows = tex.split(/\\\\|\\cr(?![a-zA-Z])/);
  if (rows.length * Math.max(...rows.map((row) => row.split('&').length)) > MAX_FILLED) return null;
  // In TeX the rest of the line would be a comment.
  const source = tex.replace(/\\[^]|%/g, (found) => (found === '%' ? '\\%' : found));
  try {
    const tree = temml.__renderToMathMLTree(source, {
      displayMode: isOwn,
      throwOnError: true,
      trust: false,
      maxExpand: 200,
      maxSize: [MAX_LENGTH_EM, 20],
    }) as Node;
    const signs = new Signs(isOwn, mostElements(tex.length)).read(tree);
    return isWhole(source, signs) ? signs : null;
  } catch {
    return null;
  }
}

const ELEMENTS: ReadonlySet<string> = new Set<Sign['element']>([
  'math',
  'mrow',
  'mstyle',
  'mi',
  'mo',
  'mn',
  'mtext',
  'mspace',
  'mfrac',
  'msqrt',
  'mroot',
  'msub',
  'msup',
  'msubsup',
  'munder',
  'mover',
  'munderover',
  'mmultiscripts',
  'mprescripts',
  'mtable',
  'mtr',
  'mtd',
]);
// What they do more would shift their content, lay it over another or put a ground under it.
const ROWS = new Set(['mpadded', 'none', 'mphantom', 'menclose']);

const STRIKES: Record<string, Look> = {
  updiagonalstrike: 'strike-up',
  downdiagonalstrike: 'strike-down',
  'updiagonalstrike downdiagonalstrike': 'strike-both',
  horizontalstrike: 'strike',
  box: 'box',
};

const IS = /^(?:true|false)$/;
const LENGTH = /^(?:\d+\.?\d*|\.\d+)(?:em|ex|pt|px)$|^0$/;
const SETTINGS: Record<Setting, RegExp> = {
  accent: IS,
  accentunder: IS,
  displaystyle: IS,
  fence: IS,
  form: /^(?:prefix|infix|postfix)$/,
  largeop: IS,
  linethickness: LENGTH,
  lspace: LENGTH,
  mathvariant: /^normal$/,
  maxsize: LENGTH,
  minsize: LENGTH,
  movablelimits: IS,
  rspace: LENGTH,
  scriptlevel: /^[0-2]$/,
  separator: IS,
  stretchy: IS,
  symmetric: IS,
};
const BORDER = /^0\.\d+em (?:solid|dashed|double) ?$/;
const STYLES: Record<SignStyle, RegExp> = {
  borderBottom: BORDER,
  borderLeft: BORDER,
  borderRight: BORDER,
  borderTop: BORDER,
  fontWeight: /^(?:bold|normal)$/,
  paddingLeft: LENGTH,
  paddingRight: LENGTH,
};
// Our font has no such sign, and in the one behind it WebKit finds no large form and draws nothing.
const NEVER_LARGE = /[\u2a07\u2a08\u2a0a\u2a0b\u2a0d-\u2a10\u2a12-\u2aff]/;
const LARGE = /[\u220f-\u2211\u222b-\u2233\u22c0-\u22c3\u2a00-\u2a1f]/;
const LOW = /^m(?:ath|row|style|i|n|o|text|space|sub|sup|subsup|over)$/;
// Where a minus stands, and the middle of a bracket.
const AXIS_EM = 0.25;
const LOOKS =
  /^(?:(?:chr|wbk)-(?:sml|med|lrg|acc|vec)|tml-(?:vec|hat|tilde|(?:over|under)line|left|right|jot|small|(?:sml|med|lrg)-pad)(?:-|$))/;

const ABOVE_OR_BELOW = /^m(?:under|over|underover)$/;
const SCRIPTS = /^(?:msu[bp]|msubsup|mover|munder|munderover|mmultiscripts|mroot)$/;
// As in TeX: what stands above that which stands above is small, and nothing is smaller.
const LEAST = 2;
// Of an empty place, however it is made. Behind a wider one nobody looks for more.
const MAX_ROOM_EM = 2;
// Of a length that somebody has written. Only Temml has longer ones, for its arrows.
const MAX_LENGTH_EM = 2.5;
// Something to see beside these signs. Temml puts some that nobody sees behind a function's name.
const seenBeside = (signs: string) =>
  new RegExp(`[^${BLANK}\\p{Default_Ignorable_Code_Point}${signs}]`, 'u');
const VISIBLE = seenBeside('');
// With a point more, or with a line, each of these is another sign: `:`, `=`, `\u00f7`, `\u2264`.
const POINTS = String.raw`.,:;'\u2019\u2032\u00b7\u22c5`;
const THIN = String.raw`${POINTS}\p{Pd}\u2212=~\u223c<>+|\u2223/\u2282\u2283\u228f\u2290\u227a\u227b`;
const MORE_THAN_POINTS = seenBeside(POINTS);
const MORE_THAN_THIN = seenBeside(THIN);
const LETTER = /[\p{L}\p{N}\u2202\u2207\u221e]/u;
const STROKE = '\u0338';
// Of the last three Chromium draws only the stroke. Between 6 and 2 it would read 6/2.
const LONE_STROKE = new RegExp(`(?:^|[${POINTS}\\u23b0\\u23b1\\u24c8])\\u0338`);
const NO_PADDING = { paddingLeft: '0em', paddingRight: '0em' };
const BLANK_OR_WORD = new RegExp(`([${BLANK}])|[^${BLANK}]+`, 'gu');
const EM: Record<string, number> = { em: 1, ex: 0.45, pt: 0.1, px: 0.07 };

/** Temml's tree as one of ours. What ours has no word for is left out: a gap to the left, too. Many
 * of them would carry a sign over the one before it, and people would read 35 where 53 is written. */
class Signs {
  private elements = 0;
  /** Since the last sign that one can see. */
  private room = 0;

  constructor(
    private readonly isOwn: boolean,
    private readonly most: number,
  ) {}

  /** `depth` counts how often it is made smaller. */
  read(node: Node, level = 1, depth = 0): Part[] {
    if (typeof node.text === 'string' && !node.children) return [this.readText(node.text)];
    if (node.href !== undefined) throw new RangeError('a link');
    const { type, children = [] } = node;
    if (!type) return children.flatMap((child) => this.read(child, level, depth));

    this.elements += 1;
    if (this.elements > this.most || level > MAX_LEVELS) throw new RangeError('too large');
    if (!ELEMENTS.has(type) && !ROWS.has(type)) throw new RangeError('an unknown element');
    // Beside a number at the side, which we do not have: nothing in a post stands at the right.
    if (type === 'mtd' && String(node.style?.width).endsWith('%') && !children.length) return [];
    const attributes = node.attributes ?? {};
    // Without it `{5\\3}` would read 53.
    if (type === 'mo' && !children.length) throw new RangeError('the end of a line that is none');
    // A black box: without its ground nobody would see that something stands there.
    if (type === 'mspace' && 'mathbackground' in attributes) throw new RangeError('a box');
    const classes = node.classes ?? [];
    const isLine = classes.includes('tml-cancel') || classes.includes('tml-cancelto');
    const settings = settingsOf(type, attributes);
    const own = Number(settings.scriptlevel ?? depth);
    if (depth > LEAST) delete settings.scriptlevel;
    // In a line each fraction is made smaller, whatever it says.
    else depth = this.isOwn ? own : Math.max(depth, own);
    const depthOf = (at: number) =>
      depth +
      Number(type === 'mfrac' || (at > 0 && SCRIPTS.test(type))) +
      Number(at > 0 && type === 'mroot');
    if (type === 'mspace' && settings.width) {
      const ems = emsOf(settings.width);
      settings.width = `${ems > MAX_LENGTH_EM ? ems : this.take(ems)}em`;
    }
    // A browser tells their children by their number: without one, 5 to the power of 2 reads 52.
    const isCounted = type === 'mfrac' || SCRIPTS.test(type);
    // Some only hold a place, and we draw the line of others ourselves.
    const drawn =
      type === 'mphantom' || isLine
        ? []
        : children.flatMap((child, at) => {
            const parts = this.read(child, level + 1, depthOf(at));
            return isCounted && (parts.length !== 1 || typeof parts[0] === 'string')
              ? [rowOf(parts)]
              : parts;
          });
    // Temml fills short rows with cells that hold nothing at all, and by the hundred thousand they
    // hold up WebKit for ten seconds. If there is a level line, one in their place carries it on.
    // Whether there is one, only a written cell tells: below the last row Temml adds one.
    if (type === 'mtr') {
      const missing = drawn.splice(drawn.findLastIndex((cell) => !isFiller(cell)) + 1);
      const last = drawn.at(-1);
      if (missing.length && typeof last === 'object')
        drawn.push(...levelLines(last, missing.length));
    }
    // An empty sign still has the room of a sign, and so have empty fractions, exponents and cells.
    const isEmpty = !VISIBLE.test(wordsOf(drawn));
    // What a command draws by itself needs something it belongs to. Between 5 and 3 the dot of an
    // accent would read 5.3, a stroke 5-3 and a root 5,3. An empty table would lose its lines, and
    // the two would read 53. With a line at it a minus reads "equals".
    // What somebody has put above nothing comes in a row of its own.
    const base = wordsOf(SCRIPTS.test(type) ? drawn.slice(0, 1) : drawn);
    const isNothing =
      (ABOVE_OR_BELOW.test(type) &&
        drawn.slice(1).some((sign) => isOwnSign(sign) && !neededBy(sign).test(base))) ||
      (/^m(?:sqrt|root|table)$/.test(type) && !VISIBLE.test(base)) ||
      (type === 'mfrac' && settings.linethickness !== '0px' && !MORE_THAN_THIN.test(base)) ||
      (looksOf(node).some((look) => look.startsWith('strike')) && !LETTER.test(base));
    if (isNothing) throw new RangeError('a sign of nothing');
    // Nor may `\sfrac{}{}` make 5/3 of them. A slash that somebody has written stands by itself.
    if (type === 'mn' && drawn.some((part) => /^\u2044|\u2044$/.test(wordsOf([part]))))
      throw new RangeError('a fraction of nothing');
    if (isEmpty && type === 'mi') return [];
    if (isEmpty && isCounted) return drawn;
    if (type === 'mo' && NEVER_LARGE.test(wordsOf(drawn))) settings.largeop = 'false';
    // Of a sign that can stretch WebKit draws only the first character, and "does not follow" would
    // read "follows".
    if (type === 'mo' && wordsOf(drawn).includes(STROKE)) settings.stretchy = 'false';
    if (isEmpty && type === 'mo') Object.assign(settings, { lspace: '0em', rspace: '0em' });
    // The sign that Temml takes for `\bar` stands too high in WebKit and is as wide as a letter.
    if (looksOf(node).includes('accent') && drawn[0] === '\u203e') drawn[0] = '\u00af';
    // Round something low, brackets stand as if nobody had asked them to grow.
    if (!isCounted && drawn.every(isLow))
      for (const part of drawn)
        if (typeof part === 'object' && canGrow(part)) part.settings.stretchy = 'false';
    const sign: Sign = {
      element: elementOf(type, drawn.length),
      settings,
      styles: { ...stylesOf(node), ...(type === 'mtd' && isEmpty && NO_PADDING) },
      looks: depth > LEAST ? [...looksOf(node), 'least'] : looksOf(node),
      // One empty row parts two others, or begins a table. Many would carry the rest out of sight.
      children:
        type === 'mtable'
          ? drawn.filter((row, at) => hasSign(row) || at === 0 || hasSign(drawn[at - 1]))
          : drawn,
    };
    return [type === 'mo' && settings.minsize ? besideItsSize(sign, settings.minsize) : sign];
  }

  private readText(text: string): string {
    // `\not` before nothing: the stroke would go through the sign before it.
    if (LONE_STROKE.test(text)) throw new RangeError('a stroke through nothing');
    return text.replace(BLANK_OR_WORD, (part, blank?: string) => {
      if (blank) {
        // The widest of them is one em, and an ordinary one a quarter.
        const ems = /[ \u00a0]/.test(blank) ? 0.25 : 1;
        return this.take(ems) === ems ? blank : '';
      }
      if (VISIBLE.test(part)) this.room = 0;
      return part;
    });
  }

  private take(ems: number): number {
    const taken = Math.min(ems, MAX_ROOM_EM - this.room);
    this.room += taken;
    return taken;
  }
}

function elementOf(type: string, count: number): Sign['element'] {
  if (ROWS.has(type)) return 'mrow';
  // So Temml says it of `\overbrace` with something below and above.
  return type === 'mover' && count === 3 ? 'munderover' : (type as Sign['element']);
}

const rowOf = (children: Part[]): Sign => ({
  element: 'mrow',
  settings: {},
  styles: {},
  looks: [],
  children,
});

/** WebKit makes a bracket larger by what stands above the line and below it, in proportion. Round
 * an x, with nothing below, `\bigl(` would stand on the line. So it gets something of its own
 * height. */
function besideItsSize(bracket: Sign, size: string): Sign {
  // The first in a row counts as one that opens, unless it says otherwise.
  bracket.settings.form ??= bracket.settings.fence === 'true' ? 'prefix' : 'infix';
  const height = `${AXIS_EM + emsOf(size) / 2}em`;
  return rowOf([bracket, { ...rowOf([]), element: 'mspace', settings: { height } }]);
}

/** As `\left`, `\middle` and `\right` do. */
const canGrow = ({ settings }: Sign) => settings.stretchy === 'true' && settings.form !== undefined;

/** No higher than a line, with its exponents. */
const isLow = (part: Part): boolean =>
  typeof part === 'string' ||
  (LOW.test(part.element) &&
    !part.looks.includes('box') &&
    !part.settings.minsize &&
    (part.element === 'mo'
      ? canGrow(part) || (part.settings.stretchy !== 'true' && !LARGE.test(wordsOf([part])))
      : part.children.every(isLow)));

/** What has to stand below or above such a sign, or both together would be another. */
function neededBy(sign: Part): RegExp {
  const words = wordsOf([sign]);
  if (/^[\u203e\u00af_~]$/.test(words)) return MORE_THAN_THIN;
  return /^[\u02d9\u00a8\u2026.]+$/.test(words) ? MORE_THAN_POINTS : VISIBLE;
}

const isFiller = (cell: Part) => typeof cell === 'object' && cell.children.length === 0;

/** An empty cell as wide as so many columns, if the one before it has lines above or below. */
function levelLines({ styles: { borderTop, borderBottom } }: Sign, columns: number): Sign[] {
  if (!borderTop && !borderBottom) return [];
  const lines = { ...(borderTop && { borderTop }), ...(borderBottom && { borderBottom }) };
  return [
    {
      element: 'mtd',
      settings: { columnspan: String(columns) },
      styles: { ...lines, ...NO_PADDING },
      looks: [],
      children: [],
    },
  ];
}

const isOwnSign = (part: Part) =>
  typeof part === 'object' && part.element === 'mo' && hasSign(part);

const hasSign = (part?: Part) => part !== undefined && VISIBLE.test(wordsOf([part]));

const emsOf = (length: string) => parseFloat(length) * (EM[length.replace(/[\d.]+/, '')] ?? 0);

function stylesOf({ style = {}, attributes = {} }: Node): Sign['styles'] {
  const styles: Sign['styles'] = {};
  for (const [name, rule] of Object.entries(STYLES) as [SignStyle, RegExp][]) {
    const value = style[name];
    if (typeof value === 'string' && rule.test(value)) styles[name] = value;
  }
  if (attributes.style === 'font-weight:bold') styles.fontWeight = 'bold';
  return styles;
}

function settingsOf(type: string, attributes: Record<string, unknown>): Sign['settings'] {
  const settings: Sign['settings'] = {};
  for (const [name, rule] of Object.entries(SETTINGS) as [Setting, RegExp][]) {
    const value = attributes[name];
    if (value !== undefined && rule.test(String(value))) settings[name] = String(value);
  }
  // WebKit leaves out about every third line that is thinner, and 163 stands above 3980.
  if (type === 'mfrac') settings.linethickness ??= '1px';
  if (type === 'mspace')
    for (const name of ['width', 'height'] as const) {
      const value = String(attributes[name]);
      if (LENGTH.test(value)) settings[name] = value;
    }
  return settings;
}

function looksOf({ type, attributes = {}, classes = [], style = {} }: Node): Look[] {
  const looks = classes.filter((name): name is Look => LOOKS.test(name));
  if (type === 'menclose') {
    const strike = STRIKES[String(attributes.notation)];
    if (!strike) throw new RangeError('an unknown frame');
    looks.push(strike);
  }
  // `\cancelto`, and `\boxed` with its kin.
  if (classes.includes('menclose')) looks.push('strike-up');
  if (style.mathDepth === '0') looks.push('accent');
  if (style.border) looks.push('box');
  if (style.textAlign === 'left') looks.push('tml-left');
  return looks;
}

const RELATION = /^\s*[=≈≠<>≤≥≡∼≃→⇒∝]\s*$/u;
const PLUS = /^\s*[+−±∓×⋅]\s*$/u;
// About as many as a line has on a phone.
const MOST_IN_ROW = 36;

const isLong = (parts: Part[]) => wordsOf(parts).length > MOST_IN_ROW;

function rowsOf(signs: Part[]): Part[][] {
  let parts = signs;
  for (;;) {
    const [only] = parts;
    if (parts.length !== 1 || typeof only !== 'object') break;
    if (only.element !== 'math' && (only.element !== 'mrow' || hasOwnLook(only))) break;
    parts = only.children;
  }
  return cutBefore(RELATION, parts).flatMap((row) => (isLong(row) ? cutBefore(PLUS, row) : [row]));
}

function cutBefore(sign: RegExp, parts: Part[]): Part[][] {
  const rows: Part[][] = [[]];
  for (const part of parts) {
    const isBetween =
      typeof part === 'object' && part.element === 'mo' && part.settings.form !== 'prefix';
    if (isBetween && sign.test(wordsOf([part]))) {
      // At the beginning of a row it would lose its room.
      rows.push([{ ...part, settings: { ...part.settings, form: 'infix' } }]);
    } else rows.at(-1)?.push(part);
  }
  return rows.filter((row) => row.length > 0);
}

const hasOwnLook = ({ looks, styles }: Sign) => looks.length > 0 || Object.keys(styles).length > 0;

export const wordsOf = (parts: Part[]): string =>
  parts
    .map((part) => {
      if (typeof part === 'string') return part;
      // A box to fill in is seen, whatever is in it.
      return (part.looks.includes('box') ? '\u25a1' : '') + wordsOf(part.children);
    })
    .join('');

const COLOUR = String.raw`\{\s*(?:#[\da-fA-F]+|red|green|blue|black|white|gray|orange|purple|brown|pink|cyan|magenta|yellow|teal|violet|olive|lime)\s*\}`;
/** What only says how something is set. */
const SETTING = new RegExp(
  [
    String.raw`\\begin\s*\{(?:d?array|subarray)\}(?:\[[tbc]\])?\{(?:[lcr|:\s]|@\{\s*\})*\}`,
    String.raw`\\begin\s*\{align(?:at\*?|edat)\}\{\d*\}`,
    String.raw`\\(?:begin|end)\s*\{[a-zA-Z]+\*?\}(?:\[[tbc]\])?`,
    String.raw`\\(?:color|textcolor|colorbox)\s*${COLOUR}`,
    String.raw`\\fcolorbox\s*${COLOUR}\s*${COLOUR}`,
    String.raw`\\smash\s*\[[tb]\]`,
    String.raw`(?<=\\genfrac\s*(?:\{[^{}]*\}\s*){3})\{[0-3]?\}`,
    String.raw`(?<![\d.])[-+]?(?:\d+(?:\.\d*)?|\.\d+)\s*(?:em|ex|mu|pt|px|mm|cm|in|pc|bp|dd|cc|nd|nc|sp)(?![a-zA-Z])`,
    String.raw`\\(?:[a-zA-Z]+|[^])`,
  ].join('|'),
  'g',
);

/** Whether each letter and digit of the source is drawn, as often as it is written. Below the names
 * in `HIDING`, which could also hide a minus or a name of one's own. What a command draws by itself
 * counts as written, or the letters of `\sin` would stand in for hidden ones. */
function isWhole(source: string, signs: Part[]): boolean {
  const drawn = countLetters(wordsOf(signs));
  const ownWords = Array.from(source.matchAll(COMMAND), ([, name = '']) => drawnBy(name));
  const written = countLetters(source.replace(SETTING, ' ') + ownWords.join(' '));
  return [...written].every(([letter, count]) => (drawn.get(letter) ?? 0) >= count);
}

function countLetters(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  // A drawn letter is often one of its own: a script L, a bold x.
  // And without its stroke "not in" would read "in".
  for (const letter of text.normalize('NFKD').match(/[\p{L}\p{N}\u0338]/gu) ?? [])
    counts.set(letter, (counts.get(letter) ?? 0) + 1);
  return counts;
}

const known = new Map([['not', STROKE]]);
/** What a command draws by itself, as `\sin` does. */
function drawnBy(name: string): string {
  let words = known.get(name);
  if (words !== undefined) return words;
  words = '';
  for (const args of ['', '{}', '{}{}']) {
    try {
      const tree = temml.__renderToMathMLTree(`\\${name}${args}`, {
        throwOnError: true,
        trust: false,
        maxExpand: 200,
      }) as Node;
      words = wordsOf(new Signs(true, mostElements(name.length)).read(tree));
      break;
    } catch {
      // It takes more of them.
    }
  }
  known.set(name, words);
  return words;
}
