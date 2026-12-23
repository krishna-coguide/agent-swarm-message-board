// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import { on } from 'svelte/events';
import { createSubscriber } from 'svelte/reactivity';
import { apart } from '../board/apart.svelte';
import type { Board, Together } from '../board/board';
import { FromEach, PATIENCE_MS } from '../board/fromEach.svelte';
import { type Followed, followedIn } from '../frame/followed';
import { leadsFromAll, leadsIn, leadTo } from '../frame/leads';
import { DOUBLE_MS } from '../parts/double';
import { swarms } from '../remembered';
import { addressAmong, addressOf, goTo, type View } from '../router';
import type { Answers, Source } from '../wire';
import { isName, Names } from '../writing/told.svelte';
import { actOf } from './keys';
import {
  type Act,
  asksPosts,
  type Below,
  follow,
  type Goal,
  type Heard,
  isSameGoal,
  type Light,
  litIn,
  type Now,
  othersIn,
  rowsOf,
} from './light';
import { idOf } from './option';
import { type Cut, isSame, lettersOf, type Place } from './places';

/** What stands in the list, from the top. */
type Found = {
  readonly id: string;
  readonly places: readonly Place[];
  /** Null until they have come for these letters. */
  readonly members: readonly Place[] | null;
  /** Null until it has come, or is known to be asked for. `unasked`: these letters look for no posts. */
  readonly below: Light['below'];
  /** What has come since these stand, at the very end. */
  readonly late: readonly Place[];
  /** So many of these stand above what is below. Null as long as the way to the posts is not there. */
  readonly above: number | null;
  /** The same once posts stand there: without a row, until she lets it in. */
  readonly waiting: readonly Place[];
  /** All that have a row, in this order. */
  readonly rows: readonly Goal[];
  /** Where every topic that could be called so is known, the oldest ones too: in the open swarm, or in
   * all of hers. Null as long as nobody can say. */
  readonly knows: 'here' | 'everywhere' | null;
};

/** So long nobody has pressed a key: a name is whole then, and only that is asked for. */
const REST_MS = 300;

/** What was lit when an Enter led out of a search, by its step in the history of the browser: she may
 * have searched for something else before she comes Back. */
export type Lit = Record<
  string,
  (NonNullable<Now['stood']> & { readonly takesCaret: boolean }) | null
>;
/** It stays the same while she types. */
const step = () => window.navigation?.currentEntry?.key ?? '';

type Around = {
  readonly together: Pick<Together, 'boards' | 'hears' | 'lit' | 'met'>;
  /** The swarm she is in. Null while she looks at all of them. */
  readonly open: string | null;
  /** That one alone is searched. Then the letters lead nowhere else, and wait for no other one. */
  readonly isAlone?: () => boolean;
  /** Of the swarm she is in, or was in last. */
  readonly at: () => Board | null;
  readonly words: () => string;
  /** Of the page, without the words and without what is open: or each letter would be another place. */
  readonly address: () => string;
  /** The page of all topics does not lead to itself. */
  readonly isTopics: () => boolean;
  /** What stands below places and members, null until it has come. Only looked at if the letters ask
   * for posts. */
  readonly below: () => readonly Below[] | null;
  /** The posts can be asked of nobody. Only looked at if they are not asked for. */
  readonly isOffline?: () => boolean;
  /** What she may have meant if nothing at all is found, null until that can be said. */
  readonly near?: () => readonly Place[] | null;
  /** What was found besides and stands at the very end of the list, in sight. */
  readonly others?: () => readonly Place[];
  /** Whether that swarm has said which posts stand there, or is not asked for any. */
  readonly hasPosts: (board: Board) => boolean;
  readonly hrefBelow: (goal: Below) => string;
  /** Hears where an Enter leads, before it does. */
  readonly onenter?: (address: string) => void;
  /** The `listbox` under the field. Without one nothing is lit. */
  readonly list?: { readonly id: string; readonly cut: Cut };
  /** What the arrows go through where it is not drawn. */
  readonly ways?: () => readonly Goal[] | null;
};
const NO_CUT: Cut = { places: 0, members: 0, keepsLast: false };

const always = () => true;
/** None waits for another, and each answer counts at once: `follow` says what has to be waited for. */
const each = <T>(
  boards: () => readonly Board[],
  ask: (board: Board, signal: AbortSignal) => Promise<T>,
): FromEach<T> => apart(() => new FromEach<T>(boards, ask, always, undefined, always));

const isFirst = (name: string, at: number, all: readonly string[]) => all.indexOf(name) === at;
const NO_TOPICS: Answers['topics'] = { type: 'topics', topics: [], total: 0 };
const KINDS = { topic: 'topic', author: 'member', subscription: 'feed' } as const;
const placeOf = ({ board, source: { type, name } }: Followed): Place => ({
  kind: KINDS[type],
  name,
  swarm: board.swarm,
});

/** Where the letters in the field lead. Whoever shows it reads `list`, and only as long as somebody
 * does is anything asked for it. */
export class Jump {
  readonly #around: Around;
  isInField = $state(false);
  #act = $state.raw<Act | null>(null);
  /** What she has typed here, until she asks for its posts or goes Back. Any other letters the address says. */
  #typed = $state<string | null>(null);
  /** When an Enter has asked for posts. */
  #askedAt = -DOUBLE_MS;
  /** Not state: what stands is handed back to `follow` alone. */
  #before: Light | null = null;
  /** The others have been asked for their topics, and what they said holds until they say it anew. */
  #isAsked = false;
  /** The letters whose rows wait for nobody any more, as the names that were asked for with them. */
  #due = $state.raw<unknown>(null);
  #stop: (() => void) | null = null;
  /** How often she has let in what waits. */
  #letIns = $state(0);
  /** Another one each time somebody looks again after nobody did. */
  #round = $state(0);

  readonly #letters = $derived.by(() => lettersOf(this.#around.words()));
  readonly #asksAtOnce = $derived.by(() => this.#typed !== this.#around.words());
  readonly #open = $derived.by(() =>
    this.#around.together.boards.filter(({ swarm }) => this.#isOpen(swarm)),
  );
  readonly #isAlone = $derived.by(() => this.#around.isAlone?.() ?? false);
  /** Those that are asked. */
  readonly #boards = $derived.by(() => (this.#isAlone ? this.#open : this.#around.together.boards));
  /** The open one is asked by its board, but only where it is alone: all of them would be asked once a
   * minute. */
  readonly #topics = each(
    () => this.#boards.filter(({ swarm }) => swarm !== this.#around.open),
    async (board) => {
      const answer = await board.ask({ type: 'topics' });
      return answer.type === 'topics' ? answer : NO_TOPICS;
    },
  );
  readonly #names = $derived.by(() => {
    // Where all of them are searched after one alone, the others have their wait too.
    void [this.#round, this.#isAlone];
    const letters = this.#letters;
    const { hasPosts, together } = this.#around;
    const { met } = together;
    // A line answers one question after the other, and of two that wait it takes names first. So on a slow one
    // the posts would come later by that answer. Names are asked for only once the same swarm has said its
    // posts, wherever the letters ask for posts from the start.
    // Asked for later, they come to names that have been asked for already.
    const isBehind =
      untrack(() => this.#asksAtOnce) || asksPosts({ typed: letters, place: null }) === true;
    return each(
      () =>
        this.#boards.filter(
          (board) => !isBehind || met.of(board, letters) !== null || hasPosts(board),
        ),
      async (board, signal) => {
        const known = met.of(board, letters);
        if (known) return known;
        const names = new Names((call, end) => board.ask(call, end));
        const found = await names.find(letters, signal).catch(() => null);
        if (found) met.keep(board, letters, found);
        return found ?? [];
      },
    );
  });
  /** Those in which only the server can say whether there is a topic so old. */
  readonly #lacking = $derived.by(() => {
    if (!isName(this.#letters)) return [];
    return this.#open.filter((board) => {
      const known = this.#topicsOf(board);
      return (
        known !== null &&
        known.total > known.topics.length &&
        known.topics.every(({ name }) => name !== this.#letters)
      );
    });
  });
  readonly #older = $derived.by(() => {
    void this.#round;
    const name = this.#letters;
    return each<'there' | 'nowhere' | 'unsaid'>(
      () => this.#lacking,
      async (board, signal) => {
        await new Promise((done) => setTimeout(done, REST_MS));
        if (signal.aborted) return 'unsaid';
        const source = { type: 'topic', name } as const;
        const call = { type: 'feed', source, words: null, before: null } as const;
        const answer = await board.ask(call, signal).catch(() => null);
        // Refused, nobody has said anything to it, and nobody has to wait for more.
        if (answer?.type !== 'feed') return 'unsaid';
        return answer.rows.length > 0 ? 'there' : 'nowhere';
      },
    );
  });

  readonly #swarms = $derived.by((): Heard[] => {
    const { together } = this.#around;
    const boards = this.#boards;
    const letters = this.#letters;
    // A browser that keeps nothing knows only who was let in on this page.
    const all = [...swarms(), ...boards].map(({ swarm }) => swarm);
    const asked = this.#isAlone ? all.filter((swarm) => this.#isOpen(swarm)) : all;
    return asked.filter(isFirst).map((swarm) => {
      const board = boards.find((board) => board.swarm === swarm);
      const isOpen = this.#isOpen(swarm);
      const known = board && (!isOpen || board.following) ? this.#topicsOf(board) : null;
      const isThere = board ? this.#older.of(board) : null;
      const names = board ? this.#names.of(board) : null;
      return {
        swarm,
        isOpen,
        hasLine: together.hears(swarm),
        topics: known && known.topics.map(({ name, posts }) => ({ name, posts, swarm })),
        hasAllTopics: board !== undefined && known !== null && !this.#lacking.includes(board),
        older:
          isThere === null ? null : { typed: letters, found: isThere === 'there' ? letters : null },
        names: names && { typed: letters, found: names },
      };
    });
  });

  /** On a slow line all of them take long, and none is late before one has answered. */
  readonly #hasBegun = $derived.by(() =>
    this.#boards.some((board) => this.#names.of(board) !== null),
  );
  readonly #light = $derived.by(() => {
    void this.#round;
    const { address, below, near, together, words } = this.#around;
    const typed = words();
    const followed = followedIn(this.#open).map(placeOf);
    this.#before = follow(this.#before, {
      typed,
      address: address(),
      act: this.#act,
      asksAtOnce: this.#asksAtOnce,
      isInField: this.isInField,
      hers: [
        ...followed,
        ...this.#swarms.map(({ swarm }): Place => ({ kind: 'swarm', name: swarm, swarm })),
      ],
      pages: this.#pagesBeside(followed.length > 0),
      swarms: this.#swarms,
      below: () => {
        const found = below();
        return found && { typed, found };
      },
      near: () => {
        const found = near ? near() : [];
        return found && { typed, found };
      },
      stood: together.lit[step()] ?? null,
      isDue: this.#due === this.#names,
      round: this.#letIns,
      cut: this.#around.list?.cut ?? NO_CUT,
    });
    return this.#before;
  });
  readonly #goes = $derived.by(() => this.#light.goes);
  readonly #knows = $derived.by((): Found['knows'] => {
    const boards = this.#boards;
    const isWhole = ({ swarm }: Heard) => {
      const board = boards.find((board) => board.swarm === swarm);
      const known = board && this.#topicsOf(board);
      if (!known) return false;
      const isAll = known.total <= known.topics.length;
      const isNone = this.#older.of(board) === 'nowhere';
      return isAll || (this.#isOpen(swarm) && (isNone || !isName(this.#letters)));
    };
    if (!this.#swarms.filter(({ isOpen }) => isOpen).every(isWhole)) return null;
    const isHeard = (heard: Heard) => heard.isOpen || (heard.hasLine && isWhole(heard));
    return this.#swarms.every(isHeard) ? 'everywhere' : 'here';
  });
  readonly #found = $derived.by(() => {
    const light = this.#light;
    const { shown: places, called: members, below } = light;
    // Where nobody can be asked for them the page draws no way there.
    const above = below === 'unasked' && this.#around.isOffline?.() ? null : light.above;
    const late = light.late ?? [];
    const isWayMissing = below === 'unasked' && above === null;
    const rows = [
      ...[...places, ...(members ?? []), ...late.slice(0, above ?? 0)],
      ...[...(isWayMissing ? [] : rowsOf(below)), ...late.slice(above ?? 0)],
    ];
    const { waiting } = light;
    return { places, members, below, late, above, waiting, rows, knows: this.#knows };
  });
  readonly #others = $derived.by(() =>
    othersIn(this.#light, { typed: this.#around.words(), swarms: this.#swarms }),
  );

  readonly #attend = createSubscriber(() => {
    this.#stop = $effect.root(() => {
      $effect(() => {
        if (this.isInField && this.#isAsked) untrack(() => void this.#topics.again());
      });
      $effect(() => {
        if (!this.isInField && !this.#letters) return;
        this.#topics.follow();
        this.#isAsked = true;
      });
      for (const asking of [() => this.#names, () => this.#older]) {
        $effect(() => {
          const asked = asking();
          return () => asked.close();
        });
        $effect(() => asking().follow());
      }
      // One wait for rows, light and Enter. After that they go by what has come.
      $effect(() => {
        const names = this.#names;
        if (!this.#hasBegun) return;
        const clock = setTimeout(() => (this.#due = names), PATIENCE_MS);
        return () => clearTimeout(clock);
      });
      $effect(() => on(window, 'popstate', () => (this.#typed = null)));
      $effect(() => {
        const goes = this.#goes;
        if (goes) untrack(() => this.#go(goes.to));
      });
    });
    return () => {
      this.close();
      // What was under way will not come, and an old Enter leads nowhere any more.
      this.#act = null;
      this.#before = null;
      this.#round += 1;
    };
  });

  constructor(around: Around) {
    this.#around = around;
  }

  /** The page that made it goes. Nothing here may look at that any more. */
  close(): void {
    this.#stop?.();
    this.#stop = null;
  }

  /** All that is found, as it stands in the list. Null where there is none. */
  get list(): Found | null {
    const { list } = this.#around;
    if (!list) return null;
    this.#attend();
    return { id: list.id, ...this.#found };
  }

  /** Whether posts are searched for these letters. Null until that is decided: whoever looks at the rows of a
   * search before asks for them. */
  get asksPosts(): boolean | null {
    this.#attend();
    return this.#letters ? this.#light.asks : false;
  }

  /** Whom it has for these letters has not been said yet. */
  owesNames(name: string): boolean {
    this.#attend();
    return this.#swarms.some(({ swarm, names }) => swarm === name && names === null);
  }

  /** What was found and has no row in the list, topics before members. An arrow leads there once
   * it stands in sight, and nothing else does. */
  get others(): readonly Place[] {
    this.#attend();
    return this.#others;
  }

  /** Where Enter leads. Only while the caret is in the field: elsewhere it is for something else. */
  get lit(): Goal | null {
    return this.list && this.isInField ? litIn(this.#light) : null;
  }

  /** What waits gets its rows, and nothing else changes. */
  letIn(): void {
    this.#letIns += 1;
  }

  /** Of the row that is lit. A late one can have none, and then only the field says where Enter leads. */
  get litId(): string | undefined {
    return this.#idOf(this.lit);
  }

  /** Of the row that an arrow has led to, or Back. That one she wants to see. */
  get reachedId(): string | undefined {
    return this.isInField ? this.#idOf(this.#light.reached) : undefined;
  }

  /** Whether it is still one of those that let her in. */
  isHers(swarm: string): boolean {
    return this.#around.together.boards.some((board) => board.swarm === swarm);
  }

  /** What makes a link a row that the field leads to. Without the caret there it is one like any other. */
  optionOf(goal: Goal) {
    const { list, lit } = this;
    if (!list || !this.isInField) return {};
    const isLit = lit !== null && isSameGoal(goal, lit);
    return { id: idOf(list.id, goal), role: 'option', 'aria-selected': isLit } as const;
  }

  /** A key in the field, before the field hears it. */
  press(event: KeyboardEvent): void {
    if (!this.list || !this.#letters) return;
    const ways = this.#around.ways?.() ?? this.#rows;
    this.#act = actOf(event, ways, this.lit) ?? this.#act;
  }

  enter(): void {
    // The second one of a double one would open a post that she has not seen yet.
    const isSecond = performance.now() < this.#askedAt + DOUBLE_MS;
    if (this.#letters && !isSecond) this.#act = { type: 'enter' };
  }

  /** Of one letter that leads somewhere: they come below that. */
  showPosts(): void {
    this.#typed = null;
  }

  /** She has come back to where an Enter led out of the field, and writes on there. Said once: later she
   * may have left by a link. */
  takesCaret(): boolean {
    const { lit } = this.#around.together;
    const left = lit[step()];
    if (!left?.takesCaret) return false;
    lit[step()] = { ...left, takesCaret: false };
    return true;
  }

  /** She types this. What she left lit here is only for whoever comes back. */
  heard(typed: string): void {
    // Topics has no posts to show: she asks for them there, and where that leads the address says the letters.
    this.#typed = this.#around.isTopics() ? null : typed;
    // Another search begins.
    const { together, words } = this.#around;
    if (!words()) together.met.forget();
    together.lit[step()] = null;
  }

  hrefOf(goal: Goal): string {
    if (!('name' in goal)) return this.#around.hrefBelow(goal);
    const { kind, name, swarm } = goal;
    const to = (source: Source) => leadTo(swarm, source);
    const { open, together } = this.#around;
    const leads = open === null ? leadsFromAll(swarm) : leadsIn(swarm, swarms().length > 1);
    switch (kind) {
      case 'topic':
        return to({ type: 'topic', name });
      case 'member': {
        const his: View = { source: { type: 'author', name }, words: '', item: null };
        // Whoever goes to somebody from all swarms stays among them. But who stands in the side leads where the side
        // does, she herself too.
        const isShe = together.boards.some((board) => board.swarm === swarm && board.me === name);
        const isInSide = isShe || followedIn(this.#open).some((one) => isSame(placeOf(one), goal));
        return open === null && !isInSide ? addressAmong(swarm, his) : addressOf(swarm, his);
      }
      case 'feed':
        return to({ type: 'subscription', name });
      case 'swarm':
        return to({ type: 'swarm' });
      case 'inbox':
        return leads.inbox;
      case 'all':
        return leads.feed;
      case 'following':
        return leads.following;
      case 'topics':
        return leads.topics;
    }
  }

  /** With the others, which stand above whoever comes below the posts. */
  get #rows(): readonly Goal[] {
    const { above, late, rows } = this.#found;
    const others = this.#around.others?.() ?? [];
    return rows.toSpliced(rows.length - late.length + (above ?? 0), 0, ...others);
  }

  #idOf(goal: Goal | null): string | undefined {
    const { list } = this;
    if (!list || !goal) return;
    return this.#rows.some((row) => isSameGoal(row, goal)) ? idOf(list.id, goal) : undefined;
  }

  #isOpen(swarm: string): boolean {
    const { open } = this.#around;
    return open === null || swarm === open;
  }

  #topicsOf(board: Board): Answers['topics'] | null {
    return board.swarm === this.#around.open ? board.topics : this.#topics.of(board);
  }

  /** They lead where their rows in the side do. */
  #pagesBeside(followsAnything: boolean): Place[] {
    const at = this.#around.at();
    if (!at) return [];
    const { swarm, me } = at;
    return [
      { kind: 'inbox', name: 'Inbox', swarm },
      { kind: 'all', name: 'Feed', swarm },
      ...(followsAnything ? [{ kind: 'following', name: 'Following', swarm } as const] : []),
      ...(this.#around.isTopics() ? [] : [{ kind: 'topics', name: 'All topics', swarm } as const]),
      { kind: 'member', name: me, swarm },
    ];
  }

  #go(to: Goal): void {
    if (to.kind === 'search' && !this.#around.isTopics()) {
      this.#askedAt = performance.now();
      return this.showPosts();
    }
    const { onenter, together, words } = this.#around;
    together.lit[step()] = { typed: words(), found: to, takesCaret: true };
    // As after a click: the next key is for what has opened.
    const field = document.activeElement;
    if (field instanceof HTMLElement && field.matches('search input')) field.blur();
    const address = this.hrefOf(to);
    // As a press on a row in the side it lets in what waits there. A post has no number that promised that,
    // and the list in which it stands would move under her.
    if ('name' in to) onenter?.(address);
    goTo(address, 'push');
  }
}
