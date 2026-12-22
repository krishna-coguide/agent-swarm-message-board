// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Board } from '../../src/board/board';
import type { Row, Source } from '../../src/wire';

const titleOf = ({ listed: { kind, opening } }: Row) =>
  kind.type === 'post' ? kind.title : (opening ?? '');

/** The list of one of her feeds while somebody looks at it, without anything drawn. */
export class Listed {
  rows: string[] | 'gone' | null = null;
  waiting: number | 'many' = 0;
  readonly stop: () => void;

  constructor(board: Board, name: string) {
    const source: Source = { type: 'subscription', name };
    this.stop = $effect.root(() => {
      $effect(() => {
        const list = board.list(source, '');
        const { rows } = list;
        this.rows = rows === null || rows === 'gone' ? rows : rows.map(titleOf);
        this.waiting = list.waiting;
      });
    });
  }
}
