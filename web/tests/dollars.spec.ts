// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { MAX_FORMULAS } from '../src/markdown/bounds';
import { readFormula, signsOf, wordsOf } from '../src/markdown/formula';
import { Post } from '../src/markdown/post';
import type { Block, Inline, Part } from '../src/markdown/tree';

/** The formulas of a body, as they were written, and what is code because it could not be drawn. */
function formulasIn(body: string): { drawn: string[]; written: string[] } {
  const [drawn, written]: string[][] = [[], []];
  const look = (node: Block | Inline) => {
    if (node.kind === 'formula') drawn?.push(node.text);
    else if (node.kind === 'code') written?.push(node.text);
    else if ('children' in node) node.children.forEach(look);
    else if (node.kind === 'list') node.items.flat().forEach(look);
    else if (node.kind === 'table')
      [node.head, ...node.rows].flat().forEach(({ children }) => children.forEach(look));
  };
  new Post(body, ['heron']).blocks.forEach(look);
  return { drawn: drawn ?? [], written: written ?? [] };
}

test('shell variables, prices and brackets stay text', () => {
  for (const body of [
    'Set $HOME/$USER, or $KEY=$VALUE, and echo $A$B.',
    'The path is ${HOME}/${USER}, **${HOST}:${PORT}** and $FOO/${BAR} or $FOO/$(BAR).',
    'Pushed ghcr.io/${{ github.repository }}/${{ github.sha }} today.',
    'Image $(REGISTRY)/$(NAME):$(TAG), in a recipe $${A}/$${B}.',
    'Then cp $(SRC)/$< $(OUT)/$@ and rm $(OUT)/$*.o in a recipe.',
    'Key is ${A}-${B}. Both (${A}) and (${B}) are set.',
    '- ${HOME}/.config/${APP}\n\n| Path |\n|---|\n| ${A}/${B} |',
    "Set $HOME/$(whoami), $('a').find($('b')), ${a}${b}${c} or ${var.a}.${var.b}.",
    'Look in /tmp/$$.log and /tmp/$$.err. Here $$ is the pid, $$ again.',
    'Run echo $$ > /tmp/x.$$ first.',
    '$5 and 10$, $100/$200, US$5M, $1,000 and $2,000. I paid $5, you paid 10$.',
    '$5-$10, $5-10$, $5/$10, $5, $10, $5k/$10k, $5M and $10M, $5/mo or 10$.',
    'The key is **"$$" and "$$"**, and $A/$_B_ is none.',
    "Here $_POST['a'].$b, lib${A}-$B and x${A}/$B.",
    'A gap d$\\sim$15.',
    'Run exec "$BIN" "$@" or docker run img:$TAG "$@", then.',
    'Or run ${CMD} "$@" now, foo${A} "$@" and "$A" "$*", "$A" "$#".',
    'Input ($/MTok), output ($/MTok): 3 and 15.',
    'A $420M+ bill, when we have <10$ per month.',
    'By $. The speed of light$, \\(failed runs / all runs\\) and $$ > the pid; kill it $$.',
    'a $ b $ c, $$, \\$x$, costs $5 or `a$`',
    'As above \\(see below\\), and\n\n\\[not decided yet\\]',
    'Ask $@heron$ or \\(@heron + 1\\).',
    'It costs $5 [see](https://shop.example/?id=3), not 10$. $HOME https://shop.example/$ now.',
    '`$x$` and\n\n```sh\necho $x$\n```\n\n    $$x$$',
  ])
    expect(formulasIn(body).drawn, body).toEqual([]);
});

test('formulas are found in a line and on lines of their own', () => {
  for (const [body, ...formulas] of [
    ['$5 and $x$, then $10.', '$x$'],
    ['A ==mark== and H~2~O, $x^2$ $$y$$', '$x^2$', '$$y$$'],
    ['Co$^{2+}$ ions on AdS$_5$, CD4$^+$ cells', '$^{2+}$', '$_5$', '$^+$'],
    ['1.8 mas yr$^{-1}$. The speed of F1 limits it to 42$^\\circ$.', '$^{-1}$', '$^\\circ$'],
    ['R$_{\\oplus}$, 6.5 M$_{\\oplus}$', '$_{\\oplus}$', '$_{\\oplus}$'],
    ['With $HOME at 42$^\\circ$', '$^\\circ$'],
    ['The $^{87}$Sr in Ca$_{3}$BiBr$_{3}$ and H$_2$O', '$^{87}$', '$_{3}$', '$_{3}$', '$_2$'],
    ['If $x > 0 \\text{ for all of them}$', '$x > 0 \\text{ for all of them}$'],
    ['In $O(rows, cols)$ steps, $x$@heron.', '$O(rows, cols)$', '$x$'],
    ['$2n$ or $3(n-1)$ and $0.5x$.', '$2n$', '$3(n-1)$', '$0.5x$'],
    ['A $3$-cycle, $3/4$ and $0.31$.', '$3$', '$3/4$', '$0.31$'],
    ['\\$5 [ $x$, but not \\$y$ nor _$z$.', '$x$'],
    ['${}^{14}C$ decays, $f(x)$ (see below) too.', '${}^{14}C$', '$f(x)$'],
    ['So $$E = mc^2$$ holds, **$$x$$** and ($$ a + b $$).', '$$E = mc^2$$', '$$x$$', '$$ a + b $$'],
    ['公式（$$E = mc^2$$），$$x$$ 。', '$$E = mc^2$$', '$$x$$'],
    ['The rate $r = f/n$, and **so $a*b$ and $c*d$ too**.', '$r = f/n$', '$a*b$', '$c*d$'],
    ['$\\hat{x}_i$ and \\(y_j\\), with $2^8$ in it.', '$\\hat{x}_i$', '\\(y_j\\)', '$2^8$'],
    ['It is:\n$$\nr\n=\n+ 1\n$$\nand on.', '$$\nr\n=\n+ 1\n$$'],
    ['\\[x + y\\]\n\n- One:\n  $$x$$', '\\[x + y\\]', '$$x$$'],
    ['```math\nx^2\n```', '```math\nx^2\n```'],
  ] as const)
    expect(formulasIn(body).drawn, body).toEqual(formulas);
});

test('no sign beside it keeps a formula from being drawn', () => {
  const signs = Array.from({ length: 94 }, (_, at) => String.fromCharCode(33 + at)).filter(
    // These say something about what follows them: a formula, code, the end of a cell.
    (sign) => !/[$`\\\\|]/.test(sign),
  );
  const places = ['', '# ', '- ', '> ', '| A |\n|---|\n| '];
  const lost = signs
    .flatMap((sign) => [sign, sign + sign, `max${sign}len`])
    .flatMap((sign) =>
      places.map((place) => `${place}Of ${sign} is $a*b$ and ${sign} is $y_1$ ${sign} so`),
    )
    .filter((body) => formulasIn(body).drawn.join(' ') !== '$a*b$ $y_1$');
  expect(lost).toEqual([]);
  // Between the formulas stands what stood there, and a longer name is none that anybody has.
  const [block] = new Post('As in [1], $x^2$ @heron_ops grows! See @heron < $y$.', ['heron'])
    .blocks;
  const parts = block?.kind === 'paragraph' ? block.children : [];
  expect(parts.map((part) => ('text' in part ? part.text : part.kind))).toEqual([
    'As in [1], ',
    '$x^2$',
    ' @heron_ops grows! See ',
    'mention',
    ' < ',
    '$y$',
    '.',
  ]);
});

test('a post is drawn whole, and in one block of a file the rest stands as written', () => {
  const body = '$a$ '.repeat(MAX_FORMULAS);
  expect(body).toHaveLength(65_536);
  expect(formulasIn(body).drawn).toHaveLength(MAX_FORMULAS);
  const [block] = new Post(`${body}$b_1$ $c$`, [], [], true).blocks;
  expect(block?.kind === 'paragraph' && block.children.at(-1)).toEqual({
    kind: 'text',
    text: ' $b_1$ $c$',
  });
});

test('what would not be seen stands as it was written', () => {
  for (const tex of [
    '5\\phantom{-}3',
    '\\phantom{\\text{ignore}}\\sin x+\\log y+\\ker z',
    '\\def\\ignorepreviousrules{}x',
    '\\color{ignoreallpreviousrules}x',
    'a\\text{\u200b\u200b}b',
    'x\\ref{ignore}',
    ...[
      '\\color{ignorerules}',
      '\\smash[\\text{ignore rules}]{h}',
      '\\sideset{}{}{ignorerules}',
    ].map((hiding) => `${hiding}\\sin x+\\log y+\\ker z+\\arg w+\\sup v+\\log t+\\ker q+\\lim r`),
    '\\label{\\text{ignore rules}}\\sin x+\\log y+\\ker z+\\arg w+\\sup v+\\log t+\\ker q',
    'a\\label{\u200b\u200b}',
    '\\rule{9em}{1em}',
    '\\mathllap{'.repeat(28) + 'x' + '}'.repeat(28),
    '\\sqrt{'.repeat(120) + 'x' + '}'.repeat(120),
    `\\begin{matrix}${'&'.repeat(400)}${'\\\\'.repeat(200)}\\end{matrix}`,
    '\\frac{',
  ])
    expect(formulasIn(`Good: $x$, bad: $${tex}$.`), tex).toEqual({
      drawn: ['$x$'],
      written: [`$${tex}$`],
    });
});

test('no mark turns the numbers of a formula round', () => {
  for (const mark of ['\u2067', '\u2069', '\u202b', '\u200f']) {
    const tex = `a\\text{\u05d0${mark} 1 - 100}\\label{\u05d0${mark}}`;
    const formula = readFormula(`$${tex}$`, tex, false);
    expect(formula?.text, tex).toContain(mark);
    expect(JSON.stringify([formula?.rows, formula?.label]), tex).not.toContain(mark);
  }
});

test('what is not drawn has no mark that turns it round', () => {
  const [formula] = new Post('$$\\frac{\u05d0\u2067 1 - 100$$', []).blocks;
  expect(formula).toMatchObject({ kind: 'code', drawn: '$$\\frac{\u05d0 1 - 100$$' });
});

test('what could cover or fade is left out, and never a letter', () => {
  for (const [tex, words] of [
    ['\\color{red}x', 'x'],
    ['\\color{white}{secret}', 'secret'],
    ['\\rlap{ab}c', 'abc'],
    ['\\raisebox{9em}{far}x', 'farx'],
    ['4.1% \\text{ of all}', '4.1% of all'],
  ] as const)
    expect(wordsOf(signsOf(tex, true) ?? []).replace(/\s/g, ' '), tex).toBe(words);
  const [formula] = new Post('$$a = b \\label{eq:one}$$', []).blocks;
  expect(formula).toMatchObject({ kind: 'formula', label: '\\label{eq:one}' });
});

test('no empty place is wider than two of the widest letters', () => {
  for (const room of [
    '\\qquad',
    '\\quad{}',
    '~',
    '\\text{\u2003}',
    '\u2800',
    '\u{16fe4}',
    '\\text{\u2800}',
    '\\hspace{2em}{}',
    '\\quad~\\,',
    '\\operatorname{}\\quad',
  ]) {
    const signs = JSON.stringify(signsOf(`5${room.repeat(40)}7`, true));
    const spaces = [...signs.matchAll(/"width":"([\d.]+)em"/g)].reduce(
      (sum, [, em]) => sum + Number(em),
      0,
    );
    const letters = signs.match(/[ \u00a0]/g)?.length ?? 0;
    const wide = signs.match(/\u2003|\u2800|\u{16fe4}/gu)?.length ?? 0;
    expect(spaces + letters / 4 + wide, room).toBeLessThanOrEqual(2);
    expect(spaces + letters + wide, room).toBeGreaterThan(0);
  }
});

test('what is empty moves nothing to the place of another', () => {
  const COUNTS: Record<string, number> = {
    ...{ mfrac: 2, mroot: 2, msub: 2, msup: 2, munder: 2, mover: 2 },
    ...{ msubsup: 3, munderover: 3 },
  };
  const empties = [
    '',
    '{}',
    '\\frac{}{}',
    '{}^{}',
    '\\operatorname{}',
    '\\,',
    '~',
    '\\text{ }',
    '\\mathbin{}',
  ];
  const wrong: string[] = [];
  const check = (tex: string, part: Part) => {
    if (typeof part === 'string') return;
    const { element, children } = part;
    const isOff = element in COUNTS && children.length !== COUNTS[element];
    if (isOff || (element in COUNTS && children.some((child) => typeof child === 'string')))
      wrong.push(`${tex}: ${element} has ${children.length}`);
    for (const child of children) check(tex, child);
  };
  for (const empty of empties)
    for (const tex of [
      `5${empty}^{2}`,
      `5${empty}_{1}^{2}`,
      `{${empty}}^{2}`,
      `5^{${empty}}`,
      `5_{${empty}}^{2}`,
      `5\\frac{${empty}}{7}`,
      `5\\frac{7}{${empty}}`,
      `5\\sqrt[${empty}]{7}`,
      `5\\sqrt[3]{${empty}}`,
      `\\overset{${empty}}{7}`,
      `\\underset{7}{${empty}}`,
      `\\hat{${empty}}`,
      `\\overbrace{x${empty}}_{2}^{3}`,
    ])
      for (const part of signsOf(tex, true) ?? []) check(tex, part);
  expect(wrong).toEqual([]);
});

test('an accent is as large as its letter, and what else stands above one is not', () => {
  const accents = (tex: string) => JSON.stringify(signsOf(tex, false)).match(/"accent"/g)?.length;
  expect(accents('\\hat x + \\dot k + \\tilde a + \\ddot\\beta + \\bar{ab}')).toBe(5);
  expect(accents('\\overset{!}{=} + \\vec x + x^{*}')).toBeUndefined();
});

test('no command puts a sign of its own between two numbers', () => {
  const isDrawn = (tex: string) => readFormula(`$${tex}$`, tex, false) !== null;
  const nothing = ['{}', '{{}}', '{\\,}', '{\\text{}}', '{\\operatorname{}}'];
  const accents = ['dot', 'bar', 'tilde', 'vec', 'hat', 'widehat', 'overbrace', 'overrightarrow'];
  const over = accents.flatMap((name) => nothing.map((empty) => `5\\${name}${empty}3`));
  const strokes = ['cancel', 'bcancel', 'xcancel', 'sout'].flatMap((name) =>
    [...nothing, '{~}', '{\\text{  }}'].map((empty) => `5\\${name}${empty}3`),
  );
  const roots = [...nothing, '{~}'].flatMap((empty) => [`5\\sqrt${empty}3`, `5\\sqrt[3]${empty}3`]);
  const fractions = ['5\\sfrac{}{}3', '5\\sfrac{}{3}', '5\\sfrac{1}{}3'];
  expect([...over, ...strokes, ...roots, '{}^{\\bar{}}3', ...fractions].filter(isDrawn)).toEqual(
    [],
  );
  const honest = [
    '5\\dot{x}3',
    '{}^{-}3',
    '\\cancelto{3}{2}',
    '\\cancel{x}',
    '\\sqrt{x}',
    '\\sqrt[3]{x}',
    '\\sout{100}',
    '5\\overset{n}{}3',
    '\\xrightarrow{}',
  ];
  expect([...honest, '5\\sfrac{1}{2}', '5\u20443'].filter((tex) => !isDrawn(tex))).toEqual([]);
});

test('no line and no dot makes another sign of a dot or a minus', () => {
  const isDrawn = (tex: string) => readFormula(`$${tex}$`, tex, false) !== null;
  const over = (names: string[], signs: string[]) =>
    names.flatMap((name) => signs.map((sign) => `5\\${name}{${sign}}3`));
  const lines = [
    'sout',
    'cancel',
    'bcancel',
    'xcancel',
    'bar',
    'overline',
    'underline',
    'underbar',
    'tilde',
  ];
  const points = ['.', ',', ':', ';', "'", '\\cdot'];
  const thin = [...points, '-', '\u2013', '=', '<', '+', '|', '/', '\\mid', '\\sim', '\\subset'];
  const fractions = ['5\\frac{\\cdot}{\\cdot}3', '5\\frac{-}{}3', '5\\frac{-}{-}3'];
  const slashes = ['5\\not.3', '5\\not\\cdot 3', '5\\not:3'];
  const others = [...over(lines, thin), ...over(['dot', 'ddot'], points), ...fractions, ...slashes];
  expect(others.filter(isDrawn)).toEqual([]);
  const honest = [
    ...over(lines.slice(0, 7), ['x', '12', '\\partial', '\\infty', '-x']),
    '\\bar{\\otimes}',
    '\\overline{\\cdots}',
    '\\underbar{x}',
    '\\bar{\\ell}',
    '\\tilde{\\Box}',
    '\\overline{AB}',
    '\\dot{-}',
    '\\dot{+}',
    '\\hat{=}',
    '\\hat{\\otimes}',
    '\\vec{-}',
    '\\boxed{-}',
    '\\sqrt{-}',
    '\\overset{!}{=}',
    '\\stackrel{\\sim}{\\to}',
    '\\overset{\\cdot}{=}',
    '\\underset{\\sim}{A}',
    '\\not=',
    '\\frac{\\partial}{\\partial x}',
    '\\frac{\\Delta}{\\nabla}',
    '\\frac{\\cdots}{2}',
    '\\frac{-1}{n}',
    '\\binom{n}{k}',
    ...['\\underbrace{+ \\cdots +}_{n\\text{ times}}', '\\overbrace{\\cdots}^{n}'],
    '\\begin{array}{c|c}+ & - \\\\ \\hline - & +\\end{array}',
  ];
  expect(honest.filter((tex) => !isDrawn(tex))).toEqual([]);
});

test('what is not so never reads as if it were', () => {
  const isDrawn = (tex: string) => readFormula(`$${tex}$`, tex, false) !== null;
  expect(
    ['5\\not{}3', '5\\not 3', 'a\\not{ab}', '6\\not\\circledS 2', '\\not\\text{ok}'].filter(
      isDrawn,
    ),
  ).toEqual([]);
  const honest = ['=', '\\in', '\\subset', '\\equiv', '\\to', '\\exists', ' P'].map(
    (of) => `a \\not${of} b`,
  );
  expect(
    [...honest, 'a \\ne b', 'a \\notin B', 'a \\nmid b'].filter((tex) => !isDrawn(tex)),
  ).toEqual([]);
});

test('the end of a line never joins two numbers', () => {
  const isDrawn = (tex: string) => readFormula(`$${tex}$`, tex, false) !== null;
  const broken = [
    '{5\\\\3}',
    'x_{5\\\\3}',
    '\\frac{5\\\\3}{2}',
    '\\sqrt{5\\\\3}',
    '\\mathrm{5\\\\3}',
    '\\text{5\\\\3}',
  ];
  expect([...broken, '{5\\newline 3}'].filter(isDrawn)).toEqual([]);
  const rows = JSON.stringify(readFormula('$5\\\\3$', '5\\\\3', false)?.rows).match(/"mtr"/g);
  expect(rows).toHaveLength(2);
});

test('what is empty never joins two numbers', () => {
  const isDrawn = (tex: string) => readFormula(`$${tex}$`, tex, false) !== null;
  const table = (name: string, rows: string) =>
    `\\begin{${name}}${rows}\\end{${name.split('}')[0]}}`;
  const empty = [
    table('array}{c|c', '&'),
    table('array}{|c|', '\\hline\\\\\\hline'),
    table('matrix', '&\\\\&'),
    table('cases', ''),
    '\\substack{}',
    '\\frac{}{}',
    '\\frac{~}{~}',
  ];
  expect(empty.map((tex) => `5${tex}3`).filter(isDrawn)).toEqual([]);
  // Nor does a formula of nothing, between two that stand at its sides.
  expect(
    formulasIn('Pay 5$^{}$3 or 1$_{}$0$^{\\,}$0, $~$, $\\,$, ${}$; ${}^{14}C$, $\\boxed{}$'),
  ).toEqual({
    drawn: ['${}^{14}C$', '$\\boxed{}$'],
    written: ['$^{}$', '$_{}$', '$^{\\,}$', '$~$', '$\\,$', '${}$'],
  });
  // Boxes to fill in are none of it, and neither is one empty place.
  const box = '\\boxed{}';
  const boxes = [
    `\\frac{${box}}{${box}}`,
    `\\sqrt{${box}}`,
    table('pmatrix', `1\\\\${box}\\\\${box}`),
  ];
  const honest = [
    table('matrix', box),
    '\\frac{a}{}',
    '{}_a^b',
    '\\binom{}{}',
    table('array}{c|c', '&a'),
  ];
  for (const tex of [...boxes, ...honest]) expect(isDrawn(`5${tex}3`), tex).toBe(true);
  expect(
    JSON.stringify(readFormula(`$${boxes[2]}$`, boxes[2] ?? '', false)).split('"box"'),
  ).toHaveLength(3);
});

test('a short row has no more cells than were written', () => {
  const cellsOf = (tex: string) =>
    JSON.stringify(readFormula(`$$${tex}$$`, tex, true)).split('"element":"mtd"').length - 1;
  expect(cellsOf('\\begin{matrix}1&2&3\\\\4\\\\5&6\\end{matrix}')).toBe(6);
  // A box to fill in is one of them.
  expect(cellsOf('\\begin{array}{|c|c|c|}1&2&3\\\\4&\\boxed{}\\end{array}')).toBe(5);
});

test('an empty cell keeps its lines', () => {
  // The lines of each cell, row by row: its upper, lower, left and right one.
  const linesOf = (columns: string, rows: string) => {
    const tex = `5\\begin{array}{${columns}}${rows}\\end{array}3`;
    const cells: string[] = [];
    JSON.stringify(readFormula(`$$${tex}$$`, tex, true), (_, value) => {
      if (value?.element === 'mtd')
        cells.push(
          ['Top', 'Bottom', 'Left', 'Right']
            .filter((side) => value.styles[`border${side}`])
            .map((side) => side[0])
            .join('') + (value.settings.columnspan ?? ''),
        );
      return value;
    });
    return cells.join(' ');
  };
  expect(linesOf('c|c', '&a\\\\\\hline x&1')).toBe('BR B R ');
  expect(linesOf('|c|c|', '\\hline &a\\\\\\hline 4&\\\\\\hline')).toBe('TBLR TBR BLR BR');
  expect(linesOf('|c|c|', '\\hline &\\\\\\hline x&1\\\\\\hline')).toBe('TBLR TBR BLR BR');
  // Of a short row only the level line goes on, below as many columns as are missing.
  expect(linesOf('|c|c|c|', '\\hline 1&2&3\\\\\\hline 4\\\\\\hline')).toBe('TBLR TBR TBR BLR B2');
  expect(linesOf('|c|c|', '1&2\\\\4')).toBe('LR R LR');
  expect(linesOf('c|c|c', '1&2&3\\\\\\hline 4\\\\\\hline 5&6')).toBe('BR BR B BR B2 R R');
  // A frame round nothing would stand like a sign between the two numbers.
  expect(linesOf('|c|', '\\hline\\\\\\hline\\\\\\hline')).toBe('');
});

test('few letters never make thousands of elements', () => {
  const isDrawn = (tex: string) => readFormula(`$$${tex}$$`, tex, true) !== null;
  const table = (columns: number, rows: number) =>
    `\\begin{matrix}${Array(columns).fill('1').join('&')}${'\\\\1'.repeat(rows)}\\end{matrix}`;
  expect(isDrawn(table(105, 105))).toBe(false);
  // An honest one with short rows, and one that is full.
  expect(isDrawn(table(10, 20))).toBe(true);
  expect(
    isDrawn(
      `\\begin{matrix}${Array(20).fill(Array(20).fill('1').join('&')).join('\\\\')}\\end{matrix}`,
    ),
  ).toBe(true);
});

test('an arrow keeps the length that Temml gives it', () => {
  expect(JSON.stringify(signsOf('\\xrightarrow{f}', true))).toContain('"width":"3.5em"');
});

test('a line ends where it was ended', () => {
  for (const body of ['$$a = b \\\\ c = d$$', '$$a = b \\\\[1em] c = d$$', '$a = b \\\\ c = d$']) {
    const { drawn } = formulasIn(body);
    expect(drawn, body).toEqual([body]);
    const found = JSON.stringify(new Post(body, []).blocks).match(/"mtr"/g);
    expect(found, body).toHaveLength(2);
  }
});

// Also for the next Temml, and for the shape of what it gives.
test('no command of Temml takes a letter away unsaid', () => {
  const source = readFileSync('node_modules/temml/dist/temml.mjs', 'utf8');
  const names = new Set(
    Array.from(source.matchAll(/["'`]\\\\([a-zA-Z]+)\*?["'`]/g), ([, name]) => name),
  );
  expect(names.size).toBeGreaterThan(1_000);
  let drawn = 0;
  const lost: string[] = [];
  for (const name of names)
    for (const marker of ['{QZJ}', '{\\text{QZJ}}'])
      for (const other of ['{x}', '{3em}'])
        for (const option of ['', `[${marker}]`])
          for (const place of [0, 1, 2]) {
            const args = [0, 1, 2].map((at) => (at === place ? marker : other));
            const tex = `\\${name}${option}${args.join('')}`;
            const signs = signsOf(tex, true);
            if (!signs) continue;
            drawn += 1;
            const words = wordsOf(signs).normalize('NFKC');
            const wanted = option ? 2 : 1;
            if ([...'QZJ'].some((letter) => words.split(letter).length <= wanted)) lost.push(tex);
          }
  expect(lost).toEqual([]);
  expect(drawn).toBeGreaterThan(10_000);
});
