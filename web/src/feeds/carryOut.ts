// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../board/board';
import { LIMITS } from '../board/contract';
import type { Refusal } from '../wire';
import { LOST, untilOnline, watchLine } from './line.svelte';
import { next, type Outcome, type Press } from './press';

type Asked = Pick<Board, 'ask' | 'offlineSince'>;

/** `press` is what is left of it to try again. */
export type Refused = { type: 'refused'; refusal: Refusal; press: Press };

/** Looks at what is there, does the next thing, and looks again, until nothing is left to do. It waits
 * for a line as long as there is none. */
export async function carryOut(board: Asked, first: Press): Promise<Outcome | Refused> {
  let press = first;
  let refused: Refusal | null = null;
  for (;;) {
    await untilOnline(board);
    const line = watchLine(board);
    try {
      const said = await board.ask({ type: 'subscriptions' }, line.signal);
      if (said.type === 'refused') return { type: 'refused', refusal: said.refusal, press };
      const feeds = new Map(said.subscriptions.map(({ name, follows }) => [name, follows]));
      for (;;) {
        const step = next(feeds, press, LIMITS);
        if (step.type !== 'step') return step;
        // Also when no answer comes: the call may have been carried out.
        press = step.then;
        const answer = await board.ask(step.call, line.signal);
        if (answer.type === 'refused') {
          const { refusal } = answer;
          const isAgain = JSON.stringify(refusal) === JSON.stringify(refused);
          if (isAgain || !isOvertaken(refusal)) return { type: 'refused', refusal, press };
          refused = refusal;
          break;
        }
        if (answer.holds) feeds.set(press.name, answer.holds);
        else feeds.delete(press.name);
      }
    } catch (reason) {
      if (reason !== LOST) throw reason;
    } finally {
      line.stop();
    }
  }
}

/** It would have fitted, so somebody has changed it since the question. */
const isOvertaken = (refusal: Refusal) =>
  refusal.code === 'invalid' && (refusal.problem === 'too_many' || refusal.problem === 'empty');
