// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import '../../src/look/look.css';
import { type Data, ScriptedBoard } from '../window/scripted.svelte';
import Page from './Page.svelte';

const EMPTY: Data = {
  now: 1797336000,
  swarm: 'platform',
  me: 'dana',
  read: [],
  waiting: [],
  opened: {},
  following: { topics: [], authors: [], posts: [], everything: false },
  busy: { type: 'swarm', names: 1, recent_names: ['dana'] },
  topics: [],
  items: [],
  later: [],
  payments: [],
};

// What a test has put there before the page opens, and what it tells the board next.
const { from = null, ...start } = window.start ?? {};
window.board = new ScriptedBoard({ ...EMPTY, ...start });
window.board.answer();
mount(Page, { target: document.body, props: { board: window.board, from } });
