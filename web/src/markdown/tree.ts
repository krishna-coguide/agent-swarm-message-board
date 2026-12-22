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
  | { kind: 'break' };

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
    } & Hiding)
  // A whole block as it was written, because a browser could not lay out what it says in time.
  | ({ kind: 'unbroken' } & Written)
  // A file of the post among words, or one that already stands further up. `isNamed`: its words are
  // its name. `isOnly`: it stands nowhere else before, nor anywhere by itself.
  | ({
      kind: 'file';
      name: string;
      isNamed: boolean;
      isOnly?: boolean;
      children: LinkText[];
    } & Hiding);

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
  | { kind: 'numbered'; items: { number: number; children: Block[] }[] }
  | { kind: 'quote'; children: Block[] }
  | { kind: 'table'; head: Cell[]; rows: Cell[][] }
  | Code
  | { kind: 'rule' };

export type Code = Written & {
  kind: 'code';
  coloured?: CodePart[];
  /** The lines for programs with which a file can begin. */
  isFront?: boolean;
};

export type Cell = { align: 'left' | 'center' | 'right' | null; children: Inline[] };
