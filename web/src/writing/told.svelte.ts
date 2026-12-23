// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { Board } from '../board/board';
import { LIMITS } from '../board/contract';
import { readText } from './marks';

/** Nobody can be called otherwise. */
export const isName = (name: string) =>
  /^[a-z0-9][a-z0-9-]*$/.test(name) && name.length <= LIMITS.name_max_chars;

const ASK_AGAIN_MS = 5000;

/** Who there is in the swarm, as far as somebody has asked. */
export class Names {
  readonly #exists = new SvelteMap<string, boolean>();
  /** When each was asked for last. Never again while no answer has come. */
  readonly #asked = new SvelteMap<string, number>();

  constructor(private readonly ask: Board['ask']) {}

  /** Undefined until it is known. */
  exists(name: string): boolean | undefined {
    return isName(name) ? this.#exists.get(name) : false;
  }

  /** Those that begin so. */
  find = async (start: string, signal?: AbortSignal): Promise<string[]> => {
    if (!isName(start)) return [];
    const answer = await this.ask({ type: 'names', start }, signal);
    if (answer.type === 'refused') throw new Error(`names: ${answer.refusal.code}`);
    // They come in order, so a name stands before all that only begin with it.
    this.#exists.set(start, answer.names.includes(start));
    for (const name of answer.names) this.#exists.set(name, true);
    return answer.names;
  };

  /** Whoever is not here yet may join while she writes, so only a yes holds. */
  askFor(name: string): void {
    // Or a question that failed would be asked again at once, and so on.
    const last = untrack(() => this.#asked.get(name) ?? 0);
    const isFresh = Date.now() - last < ASK_AGAIN_MS;
    if (!isName(name) || this.exists(name) || isFresh) return;
    this.#asked.set(name, Infinity);
    this.find(name).then(
      () => this.#asked.set(name, Date.now()),
      () => this.#asked.set(name, 0),
    );
  }
}

type Written = {
  title: string;
  /** The names in the text, as its field has read them: once for each key is enough. */
  named: string[];
  /** Those in the words of a picture. */
  beside: string[];
  /** The name at the caret. */
  unfinished: string | null;
};

export type Told = {
  /** Every name in it once, also those nobody has. */
  readonly named: string[];
  readonly told: string[];
  readonly nobody: string[];
  /** Named only beside a picture, where it tells nobody. */
  readonly missed: string[];
};

/** Whom a text will tell, while it is being written, and which names nobody has. */
export function followTold(names: Pick<Names, 'exists' | 'askFor'>, written: () => Written): Told {
  const title = $derived(readText(written().title).names);
  const named = $derived([...title, ...written().named.filter((name) => !title.includes(name))]);
  const isFinished = (name: string) => name !== written().unfinished || names.exists(name);
  const finished = $derived(named.filter(isFinished));
  const beside = $derived(
    written().beside.filter((name) => !named.includes(name) && isFinished(name)),
  );

  // A pasted text can have thousands, and more than ten cannot be posted.
  const asked = $derived([...finished, ...beside].slice(0, 2 * LIMITS.item_max_mentions));
  $effect(() => asked.forEach((name) => names.askFor(name)));

  return {
    get named() {
      return named;
    },
    get told() {
      return finished.filter((name) => names.exists(name));
    },
    get nobody() {
      return finished.filter((name) => names.exists(name) === false);
    },
    get missed() {
      return beside.filter((name) => names.exists(name));
    },
  };
}
