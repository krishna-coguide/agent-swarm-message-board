// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import '../../src/look/look.css';
import { topicsOf } from '../../src/router';
import { ScriptedBoard } from '../window/scripted.svelte';
import Page from './Page.svelte';
import { CASES, worldOf } from './world';

const asked = new URLSearchParams(location.search);
const data = worldOf(CASES.find((name) => name === asked.get('case')) ?? 'loud');

// The page has an address of the application, so that its links lead to one.
history.replaceState(null, '', topicsOf(data.swarm));

// The tests tell it what happens next.
window.board = new ScriptedBoard(data);
if (!asked.has('silent')) window.board.answer();
mount(Page, { target: document.body, props: { board: window.board } });
