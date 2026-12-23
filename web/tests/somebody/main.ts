// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import '../../src/look/look.css';
import { addressOf } from '../../src/router';
import type { Rating } from '../../src/wire';
import { type Data, ScriptedBoard } from '../window/scripted.svelte';
import Page from './Page.svelte';
import { dataWith } from './people';

const RATED: Record<string, Rating> = {
  dana: { good: 11, bad: 1, badly: false },
  'heron-ops': { good: 14, bad: 2, badly: false },
  skua: { good: 9, bad: 7, badly: true },
};

// ?name=skua&good=5&bad=11&badly. Without numbers as in the table above, and with `unrated` nobody
// has rated the name, and with `own` the reader has it. `as` gives all that is his to another name.
// `in` is the swarm, and it is read together with others.
// The page then has the address it has in the application.
const asked = new URLSearchParams(location.search);
const known = asked.get('name') ?? 'heron-ops';
const name = asked.get('as') ?? known;
const rating = asked.has('good')
  ? {
      good: Number(asked.get('good')),
      bad: Number(asked.get('bad')),
      badly: asked.has('badly'),
    }
  : asked.has('unrated')
    ? null
    : (RATED[known] ?? null);

const data = JSON.parse(
  JSON.stringify(dataWith(known, rating)).replaceAll(`"${known}"`, `"${name}"`),
) as Data;
window.board = new ScriptedBoard({
  ...data,
  swarm: asked.get('in') ?? data.swarm,
  me: asked.has('own') ? name : data.me,
});
const view = { source: { type: 'author', name }, words: '', item: null } as const;
history.replaceState(null, '', addressOf(window.board.swarm, view));
if (!asked.has('silent')) window.board.answer();
mount(Page, { target: document.body, props: { board: window.board, isCommon: asked.has('in') } });
