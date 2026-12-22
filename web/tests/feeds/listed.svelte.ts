// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board, List } from '../../src/board/board';
import type { Row, Source } from '../../src/wire';

const titleOf = ({ listed: { kind, opening } }: Row) =>
  kind.type === 'post' ? kind.title : (opening ?? '');

/** The list of one of her feeds, or of the whole swarm, while somebody looks at it, without anything
 * drawn. */
export class Listed {
  rows: string[] | 'gone' | null = null;
  waiting: number | 'many' = 0;
  /** Those of the rows that are new. */
  news: string[] = [];
  private list: List | null = null;
  readonly stop: () => void;

  constructor(board: Board, name: string | null) {
    const source: Source = name === null ? { type: 'swarm' } : { type: 'subscription', name };
    this.stop = $effect.root(() => {
      $effect(() => {
        const list = board.list(source, '');
        const { rows } = list;
        this.list = list;
        const isThere = rows !== null && rows !== 'gone';
        this.rows = isThere ? rows.map(titleOf) : rows;
        this.news = isThere ? rows.filter((row) => list.isNew(row)).map(titleOf) : [];
        this.waiting = list.waiting;
      });
    });
  }

  letIn(): void {
    this.list?.letIn();
  }

  opened(): void {
    this.list?.opened();
  }
}
