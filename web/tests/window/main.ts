// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import '../../src/look/look.css';
import { addressOf } from '../../src/router';
import Page from './Page.svelte';
import { DATA, ScriptedBoard } from './scripted.svelte';

// The page has an address of the application, so that its links lead to one.
const asked = new URLSearchParams(location.search);
const item = Number(asked.get('item')) || null;
const view = { source: { type: 'swarm' }, words: '', item } as const;
history.replaceState(null, '', addressOf(DATA.swarm, view));

// The tests tell it what happens next.
window.board = new ScriptedBoard();
if (asked.has('later')) window.board.talkOn();
if (asked.has('payments')) window.board.fillPayments();
if (!asked.has('silent')) window.board.answer();
mount(Page, {
  target: document.body,
  props: { board: window.board, isMorning: asked.has('morning') },
});
