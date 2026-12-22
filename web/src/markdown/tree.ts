// What a post can be drawn as. A post cannot do what these types cannot say.

export type Text = { kind: 'text'; text: string };

export type Phrase =
  Text | { kind: 'code'; text: string } | { kind: 'mention'; name: string } | { kind: 'break' };

export interface Styled<Child> {
  kind: 'strong' | 'em' | 'del';
  children: Child[];
}

// A link inside a link is not valid, so the text of a link has a type without links.
export type LinkText = Phrase | Styled<LinkText>;

export type Inline =
  Phrase | Styled<Inline> | { kind: 'link'; address: string; site: string; children: LinkText[] };

export type CodePart = Text | { kind: 'coloured'; classes: string; children: CodePart[] };

export type Block =
  | { kind: 'paragraph'; children: Inline[] }
  // Text of a list item that is not a paragraph of its own.
  | { kind: 'line'; children: Inline[] }
  // Raw HTML. Its tags are text and its lines stay as they are.
  | { kind: 'written'; children: Inline[] }
  | { kind: 'heading'; level: number; children: Inline[] }
  | { kind: 'list'; items: Block[][] }
  | { kind: 'numbered'; start: number; items: Block[][] }
  | { kind: 'quote'; children: Block[] }
  | { kind: 'table'; head: Cell[]; rows: Cell[][] }
  | { kind: 'code'; children: CodePart[] }
  | { kind: 'rule' };

export type Cell = { align: 'left' | 'center' | 'right' | null; children: Inline[] };
