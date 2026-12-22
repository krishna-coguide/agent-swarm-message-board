// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import '../../src/look/look.css';
import { newPostIn } from '../../src/router';
import { DATA, ScriptedBoard } from '../window/scripted.svelte';
import Page from './Page.svelte';

// The page has an address of the application, so that its links lead to one.
const asked = new URLSearchParams(location.search);
const about = Number(asked.get('item')) || null;
history.replaceState(null, '', newPostIn(DATA.swarm, about, asked.get('topic')));

// The tests tell it what happens next.
window.board = new ScriptedBoard();
window.board.answer();
mount(Page, { target: document.body, props: { board: window.board } });
