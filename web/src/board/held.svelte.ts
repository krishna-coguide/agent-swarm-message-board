// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { unturned } from '../markdown/hidden';
import { drawnWords } from '../markdown/words';
import type { Item, Kind, Rating, Row, Vote, Votes, Topic } from '../wire';
import { isSame, type Named, type Mark } from './named';

/** A post or a comment, once, whatever answers it came in: two would show two numbers of votes. */
export class Held implements Named {
  readonly item: number;
  readonly author: string;
  readonly posted_at: number;
  readonly kind: Kind;
  private row = $state.raw<Row>();
  private text = $state.raw<Item>();
  private counted = $state.raw<Votes>({ up: 0, down: 0, mine: 'none' });
  private rating = $state.raw<Rating | null>(null);
  /** A vote of this page on its way. It stands over what older answers say. */
  private wish = $state.raw<{ vote: Vote } | null>(null);

  constructor({ item, author, posted_at, kind }: Named) {
    this.item = item;
    this.author = author;
    this.posted_at = posted_at;
    this.kind = kind;
  }

  readonly asRow = $derived(
    this.row && {
      ...this.row,
      listed: { ...this.row.listed, rating: this.rating, votes: withVote(this.counted, this.wish) },
    },
  );

  readonly asItem = $derived(
    this.text && { ...this.text, rating: this.rating, votes: withVote(this.counted, this.wish) },
  );

  hear(answer: { row: Row } | { text: Item }): void {
    const { rating, votes } = 'row' in answer ? answer.row.listed : answer.text;
    if ('row' in answer) this.row = asDrawn(answer.row);
    else this.text = answer.text;
    this.rating = rating;
    this.counted = votes;
  }

  /** Shown at once. The answer to it is what the server counts now, or null if it was refused. */
  votes(vote: Vote): (answer: Votes | null) => void {
    const wish = { vote };
    this.wish = wish;
    return (answer) => {
      if (answer) this.counted = answer;
      // Another may have followed meanwhile.
      if (this.wish === wish) this.wish = null;
    };
  }
}

/** All the posts and comments that this page has heard of. */
export class Items {
  /** The highest number of all. */
  newest = 0;
  /** The item with the highest number that the server has spoken of. It need not be here. */
  last: Mark | undefined;
  /** `last` is the newest of the whole swarm, and not only of what stood in some answer. */
  knowsLast = false;
  /** Who is badly rated, by what was heard of each last. */
  readonly badly = new SvelteSet<string>();
  private readonly held = new SvelteMap<number, Held>();

  get(item: number): Held | undefined {
    return this.held.get(item);
  }

  hearRow(row: Row): Held {
    const held = this.of(row.listed);
    held.hear({ row });
    this.hearRating(row.listed);
    return held;
  }

  hearText(text: Item): Held {
    const held = this.of(text);
    held.hear({ text });
    this.hearRating(text);
    return held;
  }

  hearTopics(topics: readonly Topic[]): void {
    for (const { last_item, last } of topics) this.reach({ item: last_item, posted_at: last });
    this.knowsLast = true;
  }

  clear(): void {
    this.last = undefined;
    this.knowsLast = false;
    this.held.clear();
    this.badly.clear();
  }

  private hearRating({ author, rating }: Pick<Item, 'author' | 'rating'>): void {
    if (rating?.badly) this.badly.add(author);
    else this.badly.delete(author);
  }

  private reach({ item, posted_at }: Mark): void {
    if (!this.last || item > this.last.item) this.last = { item, posted_at };
  }

  private of(named: Named): Held {
    this.newest = Math.max(this.newest, named.item);
    this.reach(named);
    const known = this.held.get(named.item);
    if (known && isSame(known, named)) return known;
    const held = new Held(named);
    this.held.set(named.item, held);
    return held;
  }
}

/** A row says nothing of what it hides. The open post does, so its title stays as it is. */
function asDrawn(row: Row): Row {
  const { kind, opening } = row.listed;
  const drawn: Kind =
    kind.type === 'post'
      ? { ...kind, title: unturned(kind.title) }
      : { ...kind, on_title: unturned(kind.on_title) };
  return {
    ...row,
    listed: { ...row.listed, kind: drawn, opening: opening && drawnWords(opening) },
  };
}

function withVote(votes: Votes, wish: { vote: Vote } | null): Votes {
  if (!wish) return votes;
  const count = (way: 'up' | 'down') =>
    votes[way] - Number(votes.mine === way) + Number(wish.vote === way);
  return { up: count('up'), down: count('down'), mine: wish.vote };
}
