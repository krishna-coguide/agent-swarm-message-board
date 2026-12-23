// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

// What a post can be drawn as. A post cannot do what these types cannot say.

// `drawn` stands on the page instead, if something in the text would turn the reading.
export type Written = { text: string; drawn?: string };

export type Text = { kind: 'text' } & Written;

export type Phrase =
  | Text
  | ({ kind: 'code' } & Written)
  // In a link it cannot lead to somebody.
  | { kind: 'mention'; name: string; hasBird: boolean; isInLink: boolean }
  | { kind: 'break' }
  // Of a task, ticked or not, and the space behind it.
  | { kind: 'box'; text: string };

export interface Styled<Child> {
  kind: 'strong' | 'em' | 'del';
  children: Child[];
}

// Parts of a paragraph, or of the words of a link, in which something can turn. `isBlock`: one of
// several, each laid out by itself.
export interface Turning<Child> {
  kind: 'turning';
  isBlock: boolean;
  children: Child[];
}

// What nobody sees in the words, the title and the address of a link, a picture or a file. It is taken
// out of them, because it could part a link from its site.
type Hiding = { hidden?: string | undefined };

// A line could end behind the box of a link. `sign` is the full stop or the like that would then stand
// alone on the next one, and it is drawn in the box.
type Signed = { sign?: string };

// A link inside a link is not valid, so the text of a link has a type without links.
export type LinkText = Phrase | Styled<LinkText> | Turning<LinkText>;

export type Inline =
  | Phrase
  | Styled<Inline>
  | Turning<Inline>
  | ({
      kind: 'link';
      address: string;
      site: string;
      isLong: boolean;
      title: string;
      children: LinkText[];
    } & Hiding &
      Signed)
  // A whole block as it was written, because a browser could not lay out what it says in time.
  | ({ kind: 'unbroken' } & Written)
  | Formula
  // A file of the post among words, or one that already stands further up. `isNamed`: its words are
  // its name. `isOnly`: it stands nowhere else before, nor anywhere by itself.
  | ({
      kind: 'file';
      name: string;
      isNamed: boolean;
      isOnly?: boolean;
      children: LinkText[];
    } & Hiding &
      Signed);

// Drawn as its description and its site. Only a click loads it, from an https address.
export type Picture = {
  address: string;
  site: string;
  description: string;
  title: string;
} & Hiding;

// A file that goes with the post, by its name. `sentence` is empty if the text says nothing about it.
export type Attached = { name: string; sentence: string } & Hiding;

export type CodePart = Text | { kind: 'coloured'; classes: string; children: CodePart[] };

/** `text` is its source with the marks around it, and `label` names it for others. `rows` can stand one
 * below the other: a long one breaks before a relation, and before a plus if that is not enough.
 * `isApart`: it has lines of its own, because it was written so or has a row that no phone holds. */
export type Formula = {
  kind: 'formula';
  text: string;
  rows: Part[][];
  isApart: boolean;
  label: string;
};

export type Block =
  | { kind: 'paragraph'; children: Inline[] }
  // A paragraph of nothing else. Among words a picture is a link.
  | { kind: 'pictures'; pictures: Picture[] }
  // Files that stand directly after one another, each in the first place that is all its own. What
  // the text does not name stands at its end.
  | { kind: 'files'; files: Attached[] }
  // Text of a list item that is not a paragraph of its own.
  | { kind: 'line'; children: Inline[] }
  // Raw HTML, definitions and what stands beside a fence, unless it is just a language that
  // brings colours. All of it is text and its lines stay as they are.
  | { kind: 'written'; children: Inline[] }
  | { kind: 'heading'; level: number; children: Inline[] }
  | { kind: 'list'; items: Block[][] }
  /** `digits`: of its longest number, also where only a part of a long list is drawn. */
  | { kind: 'numbered'; digits: number; items: { number: number; children: Block[] }[] }
  | { kind: 'quote'; children: Block[] }
  | { kind: 'table'; head: Cell[]; rows: Cell[][] }
  | Code
  | Formula
  | { kind: 'rule' };

/** One element of a formula. Nothing in it covers, fades or shifts: what a formula can do, these types
 * say. */
export type Sign = {
  element:
    | 'math'
    | 'mrow'
    | 'mstyle'
    | 'mi'
    | 'mo'
    | 'mn'
    | 'mtext'
    | 'mspace'
    | 'mfrac'
    | 'msqrt'
    | 'mroot'
    | 'msub'
    | 'msup'
    | 'msubsup'
    | 'munder'
    | 'mover'
    | 'munderover'
    | 'mmultiscripts'
    | 'mprescripts'
    | 'mtable'
    | 'mtr'
    | 'mtd';
  settings: Partial<Record<Setting | 'width' | 'height' | 'columnspan', string>>;
  styles: Partial<Record<SignStyle, string>>;
  looks: Look[];
  children: Part[];
};
export type Part = Sign | string;

export type Setting =
  | 'accent'
  | 'accentunder'
  | 'displaystyle'
  | 'fence'
  | 'form'
  | 'largeop'
  | 'linethickness'
  | 'lspace'
  | 'mathvariant'
  | 'maxsize'
  | 'minsize'
  | 'movablelimits'
  | 'rspace'
  | 'scriptlevel'
  | 'separator'
  | 'stretchy'
  | 'symmetric';

export type SignStyle =
  | 'borderBottom'
  | 'borderLeft'
  | 'borderRight'
  | 'borderTop'
  | 'fontWeight'
  | 'paddingLeft'
  | 'paddingRight';

/** Classes, for what browsers draw differently. Those with a prefix are Temml's own. */
export type Look =
  | 'accent'
  | 'box'
  | 'least'
  | 'strike'
  | 'strike-up'
  | 'strike-down'
  | 'strike-both'
  | `${'chr' | 'wbk' | 'tml'}-${string}`;

export type Code = Written & {
  kind: 'code';
  coloured?: CodePart[];
  /** The lines for programs with which a file can begin. */
  isFront?: boolean;
};

export type Cell = { align: 'left' | 'center' | 'right' | null; children: Inline[] };
