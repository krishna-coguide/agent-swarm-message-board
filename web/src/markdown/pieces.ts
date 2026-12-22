// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Block } from './tree';

/** A block that can have thousands of parts: items, rows or lines. */
export type Long = Extract<Block, { kind: 'list' | 'numbered' | 'table' | 'code' }>;

export type Cutter = { block: Long; count: number; cut: (from: number, to: number) => Long };

/** Cuts a long block into blocks like it, so that a browser gets it little by little. Null for one
 * that is drawn at once. */
export function cutterOf(block: Block | undefined, most: number): Cutter | null {
  const cutter = block ? cutterOfKind(block) : null;
  return cutter && cutter.count > most ? cutter : null;
}

function cutterOfKind(block: Block): Cutter | null {
  switch (block.kind) {
    case 'list': {
      const { items } = block;
      return {
        block,
        count: items.length,
        cut: (...at) => ({ ...block, items: items.slice(...at) }),
      };
    }
    case 'numbered': {
      const { items } = block;
      return {
        block,
        count: items.length,
        cut: (...at) => ({ ...block, items: items.slice(...at) }),
      };
    }
    case 'table': {
      const { rows } = block;
      return { block, count: rows.length, cut: (...at) => ({ ...block, rows: rows.slice(...at) }) };
    }
    case 'code': {
      // Its colours are in one piece.
      if (block.coloured) return null;
      const lines = block.text.split('\n');
      const drawn = block.drawn?.split('\n');
      return {
        block,
        count: lines.length,
        cut: (...at) => ({
          kind: 'code',
          text: lines.slice(...at).join('\n'),
          ...(drawn && { drawn: drawn.slice(...at).join('\n') }),
        }),
      };
    }
    default:
      return null;
  }
}
