// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../../src/board/board';
import { Reading } from '../../src/feeds/reading.svelte';
import type { Row } from '../../src/wire';

const titlesOf = (rows: readonly Row[]) =>
  rows.map(({ listed: { kind, opening } }) =>
    kind.type === 'post' ? kind.title : (opening ?? ''),
  );

/** She reads in one of her feeds: what stands there, without anything drawn. */
export class AtFeed {
  readonly reading: Reading;
  /** Not while a post lies over the list. */
  isInSight = $state.raw(true);
  /** What has stood there so far, one after the other. */
  readonly stood: string[] = [];
  readonly leave: () => void;

  constructor(
    private readonly board: Board,
    name: string,
  ) {
    this.reading = new Reading(board, name, () => {});
    const stop = $effect.root(() => {
      $effect(() => {
        const { fresh } = this.reading;
        void [this.reading.waiting, this.reading.earlier, this.reading.hasEarlier];
        if (!fresh) return;
        const now = this.seen();
        if (this.stood.at(-1) !== now) this.stood.push(now);
      });
    });
    const open = $effect.root(() => {
      $effect(() => {
        if (this.isInSight && this.reading.fresh) this.reading.opened();
      });
    });
    this.leave = () => {
      this.reading.leave();
      stop();
      open();
    };
  }

  /** The words, and the rows above the line. */
  private seen(): string {
    const { follows, fresh } = this.reading;
    return `${[...follows.topics, ...follows.authors].join(' ')}: ${titlesOf(fresh ?? []).join(', ')}`;
  }

  get best(): string[] | null {
    const { items } = this.reading.best;
    return items && titlesOf(items.flatMap((item) => this.board.row(item) ?? []));
  }

  get now() {
    const { fresh, earlier, waiting, hasEarlier, isWhole, isEnded } = this.reading;
    const { end, isEarlierRefused } = this.reading;
    const seen = fresh && this.seen();
    const states = { hasEarlier, isEarlierRefused, isWhole, isEnded, goesOn: end !== null };
    return { seen, earlier: titlesOf(earlier), waiting, ...states };
  }
}
